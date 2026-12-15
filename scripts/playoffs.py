"""Refresh a private, sanitized playoff snapshot or serve the local app."""
import asyncio, ast, json, os, sys
from datetime import datetime, timezone
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

root = Path(__file__).resolve().parents[1]
du = '--du' in sys.argv
private = root / ('.local/du' if du else '.local/tl')
snapshot = private / 'board.json'
league = 290466 if du else 1907081848

async def refresh():
    sys.path.insert(0, str(root.parent / 'ESPN-Fantasy-Football-MCP-public'))
    import espn_fantasy_server as api
    await api.authenticate()
    s = await api.get_league_snapshot(league, 2026, free_agent_limit=0)
    if isinstance(s, str):
        s = json.loads(s)
    if s.get('league_id') != league or s.get('year') != 2026 or s.get('current_week') not in (15,16,17):
        raise ValueError('No matching playoff snapshot')
    history = [await api.get_matchup_info(league, w, 2026) for w in range(1,s['current_week']+1)]
    lineups = []
    for team in s['standings'][:6]:
        t = await api.optimize_lineup(league, team['team_id'], s['current_week'], 2026)
        if not t.get('weekly_projection_available'):
            continue
        flags = {p['player']:p.get('espn_injury_status') for p in t['injury_and_availability']}
        starters = [dict(name=p['name'], position=p['position'], status=flags.get(p['name'])) for group in t['recommended_lineup']['starters'].values() for p in group]
        lineups.append(dict(team_id=team['team_id'], projection=t['weekly_projection_comparison']['recommended_lineup_projection'], starters=starters))
    return dict(league=league,standings=s['standings'], history=history, lineups=lineups)

def save(data):
    if data.get('league',1907081848)!=league or len(data['standings'])!=(12 if du else 10):
        raise ValueError('Wrong league or member count')
    weeks = [ast.literal_eval(w) if isinstance(w,str) else w for w in data['history']]
    teams = []
    for t in sorted(data['standings'],key=lambda x:x['rank'])[:6]:
        name = t['team_name']
        def find(week):
            return next((m[side+'_score'],m[other+'_team']) for m in week for side,other in [('home','away'),('away','home')] if m[side+'_team']==name)
        scores = [find(w)[0] for w in weeks[:14]]
        lineup = next((l for l in data['lineups'] if l['team_id']==t['team_id']),{})
        teams.append(dict(name=name,seed=t['rank'],record=f"{t['wins']}-{t['losses']}",scores=scores,**lineup))
    if len(teams)!=6 or next(t['team_id'] for t in data['standings'] if t['rank']==2)!=(9 if du else 7):
        raise ValueError('Verify playoff seeding')
    names=[t['name'] for t in teams]
    rounds=[]
    active=set(range(6))
    for w in weeks[14:]:
        games=[]
        for m in w:
            if all(m[k+'_team'] in names for k in ('home','away')):
                a,b=[names.index(m[k+'_team']) for k in ('home','away')]
                if {a,b}<=active:
                    games.append([a,b,m['home_score'],m['away_score']])
        if len(games)!=[2,2,1][len(rounds)]:
            raise ValueError('Verify bracket before refresh')
        rounds.append(games)
        if w is not weeks[-1]:
            for a,b,x,y in games:
                if x==y:
                    raise ValueError('Verify ESPN tie outcome')
                active.remove(a if x<y else b)
    if {tuple(sorted(g[:2])) for g in rounds[0]}!={(2,5),(3,4)}:
        raise ValueError('Unexpected quarterfinals')
    private.mkdir(parents=True,exist_ok=True)
    out=dict(members=[t['team_name'] for t in data['standings']],league=league,year=2026,at=datetime.now(timezone.utc).isoformat(),teams=teams,rounds=rounds)
    tmp=snapshot.with_suffix('.tmp')
    tmp.write_text(json.dumps(out),encoding='utf8')
    tmp.replace(snapshot)
    print('Saved private ESPN snapshot',out['at'])

class Preview(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Host')!='127.0.0.1:8765':
            return self.send_error(403)
        file=self.path.split('?')[0]
        if file=='/the-league/board.json':
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            self.wfile.write(snapshot.read_bytes())
        elif file.startswith('/the-league/') and file.split('/')[-1] in ('','predictions.js','board.js','board.css','index.html','model.js','tl192.png','tl512.png','manifest.webmanifest','sw.js') and file.count('/')==2:
            super().do_GET()
        else:
            self.send_error(404)
    def do_HEAD(self):
        self.send_error(405)

if __name__=='__main__':
    cmd=sys.argv[1]
    if du and cmd=='serve': raise ValueError('DU preview uses the isolated preview tests')
    if cmd=='serve':
        os.chdir(root/'_site')
        ThreadingHTTPServer(('127.0.0.1',8765),Preview).serve_forever()
    elif cmd=='refresh':
        save(asyncio.run(refresh()))
    elif cmd=='import':
        save(json.loads(Path(sys.argv[2]).read_text(encoding='utf-8-sig')))
