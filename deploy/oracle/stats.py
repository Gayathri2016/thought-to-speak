"""Traffic report for the beta: visitors, sign-ups, guests, takes and AI coaching, per day (Pacific time).

Run on the server:   sudo python3 /opt/thought-to-speak/app/deploy/oracle/stats.py [days]
Reads the web server's access log and the app database read-only; changes nothing.
"""
import collections
import datetime as dt
import glob
import gzip
import json
import sqlite3
import sys
from zoneinfo import ZoneInfo

DB = "/var/lib/thought-to-speak/thought_to_speak.db"
LOGS = "/var/log/caddy/access*.log*"
TZ = ZoneInfo("America/Los_Angeles")
BOTS = ("bot", "crawl", "spider", "preview", "curl", "python", "go-http", "scan", "wget", "httpx", "zgrab",
        "facebookexternalhit", "linkedin", "slack", "whatsapp", "headless", "monitor", "uptime")
GUEST = "%@guest.invalid"


def day_of(value) -> str:
    """A Unix time or an ISO timestamp → the Pacific date."""
    if isinstance(value, (int, float)):
        t = dt.datetime.fromtimestamp(value, dt.timezone.utc)
    else:
        t = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if t.tzinfo is None:
            t = t.replace(tzinfo=dt.timezone.utc)
    return t.astimezone(TZ).date().isoformat()


def visits(log_glob: str):
    people, bots, sources = collections.defaultdict(set), collections.defaultdict(set), collections.Counter()
    for f in glob.glob(log_glob):
        opener = gzip.open if f.endswith(".gz") else open
        with opener(f, "rt", errors="replace") as fh:
            for line in fh:
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                r = e.get("request", {})
                if r.get("uri", "").split("?")[0] not in ("/", "/index.html"):
                    continue
                h = r.get("headers", {})
                ua = " ".join(h.get("User-Agent", [""])).lower()
                ip = r.get("client_ip") or r.get("remote_ip")
                d = day_of(e["ts"])
                if not ua or any(b in ua for b in BOTS):
                    bots[d].add(ip)
                    continue
                people[d].add(ip)
                ref = " ".join(h.get("Referer", [""]))
                host = ref.split("/")[2] if ref.count("/") >= 2 else ""
                if host and "duckdns.org" not in host and not host.endswith("pages.dev"):   # pages.dev: referrer spam
                    sources[host.removeprefix("www.")] += 1
    return people, bots, sources


def counts(db_path: str):
    db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    per = collections.defaultdict(lambda: collections.Counter())
    for created, email in db.execute("SELECT created_at, email FROM users"):
        per[day_of(created)]["guests" if email.endswith("@guest.invalid") else "accounts"] += 1
    rows = db.execute(f"""SELECT a.created_at, a.provider, u.email LIKE '{GUEST}'
                          FROM attempts a LEFT JOIN users u ON u.id = a.user_id""")
    for created, provider, is_guest in rows:
        c = per[day_of(created)]
        c["takes"] += 1
        c["guest takes"] += 1 if is_guest else 0
        c["AI-coached"] += 1 if provider and not provider.startswith("local") else 0
    funnel = collections.defaultdict(collections.Counter)
    for key, value in db.execute("SELECT key, value FROM meta WHERE key LIKE 'ev:%'"):
        _, day, name = key.split(":", 2)
        funnel[day][name] = int(value)
    totals = {
        "accounts": db.execute(f"SELECT COUNT(*) FROM users WHERE email NOT LIKE '{GUEST}'").fetchone()[0],
        "guests": db.execute(f"SELECT COUNT(*) FROM users WHERE email LIKE '{GUEST}'").fetchone()[0],
        "takes": db.execute("SELECT COUNT(*) FROM attempts").fetchone()[0],
        "people who practiced": db.execute("SELECT COUNT(DISTINCT user_id) FROM attempts").fetchone()[0],
    }
    return per, totals, funnel


FUNNEL_COLS = [("landing", "opened"), ("landing_inapp", "in an app"), ("try", "tried"),
               ("record_start", "recorded"), ("mic_blocked", "mic blocked"), ("feedback", "got feedback")]


def main(days: int = 7, db_path: str = DB, log_glob: str = LOGS):
    people, bots, sources = visits(log_glob)
    per, totals, funnel = counts(db_path)
    today = dt.datetime.now(TZ).date()
    span = [(today - dt.timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]
    cols = ("visitors", "bots", "guests", "accounts", "takes", "guest takes", "AI-coached")
    print(f"Thought → Speak traffic, last {days} days (Pacific time)\n")
    print(f"{'day':<12}" + "".join(f"{c:>13}" for c in cols))
    for d in span:
        c = per.get(d, {})
        vals = (len(people.get(d, ())), len(bots.get(d, ())), c.get("guests", 0), c.get("accounts", 0),
                c.get("takes", 0), c.get("guest takes", 0), c.get("AI-coached", 0))
        print(f"{d:<12}" + "".join(f"{v:>13}" for v in vals))
    week = set().union(*(people.get(d, set()) for d in span)) if span else set()
    print(f"\nDistinct visitors this period: {len(week)}  (by IP address, so approximate)")
    print("All time: " + ", ".join(f"{v} {k}" for k, v in totals.items() if v is not None))
    if any(funnel.get(d) for d in span):
        print("\nWhere people drop off (anonymous counts from the app)\n")
        print(f"{'day':<12}" + "".join(f"{label:>14}" for _, label in FUNNEL_COLS))
        for d in span:
            f = funnel.get(d, {})
            print(f"{d:<12}" + "".join(f"{f.get(k, 0):>14}" for k, _ in FUNNEL_COLS))
        tot = collections.Counter()
        for d in span:
            tot.update(funnel.get(d, {}))
        if tot["landing"]:
            pct = lambda k: f"{round(100 * tot[k] / tot['landing'])}%"  # noqa: E731
            print(f"\nOf everyone who opened the site: {pct('landing_inapp')} were inside a social app, "
                  f"{pct('try')} tried it, {pct('record_start')} started recording, {pct('feedback')} got feedback.")
    if sources:
        print("Where visitors came from: " + ", ".join(f"{h} ({n})" for h, n in sources.most_common(5)))
    print("\nvisitors = real browsers that opened the site · guests/accounts = new that day · "
          "AI-coached = takes the AI coach scored")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 7)
