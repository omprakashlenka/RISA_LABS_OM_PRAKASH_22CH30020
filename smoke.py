import asyncio, sys, json
from playwright.async_api import async_playwright
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'shots'); os.makedirs(SHOTS, exist_ok=True)
URL = 'file://' + ROOT + '/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1360,'height':900})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('pageerror: '+str(e)))
        await pg.goto(URL); await pg.wait_for_selector('.tiles')
        for ws in ['pilot2027','actuals2025']:
            await pg.select_option('select[data-change=workspace]', ws)
            for t in ['overview','campaigns','diagnose','decide','execute','plan','data']:
                await pg.click(f'#nav button[data-tab={t}]'); await pg.wait_for_timeout(300)
                bad = await pg.evaluate("""()=>{const m=document.getElementById('main').innerText; const f=[]; for (const x of ['undefined','NaN','[object','could not be drawn','Infinity','null']) if (m.includes(x)) f.push(x+': '+m.substr(Math.max(0,m.indexOf(x)-80),160).replace(/\\n/g,' | ')); return f}""")
                if bad: print(ws,t,bad)
                ov = await pg.evaluate("()=>document.documentElement.scrollWidth - window.innerWidth")
                if ov>2: print(ws,t,'horizontal overflow',ov)
                await pg.screenshot(path=f'{SHOTS}/{ws}_{t}.png', full_page=True)
        for d in ['2025-02-15','2025-04-11','2025-01-20','2025-04-12']:
            await pg.fill('input[data-change=asof]', d); await pg.dispatch_event('input[data-change=asof]','change')
            for t in ['overview','campaigns','diagnose','decide','execute','plan','data']:
                await pg.click(f'#nav button[data-tab={t}]'); await pg.wait_for_timeout(150)
                bad = await pg.evaluate("""()=>{const m=document.getElementById('main').innerText; const f=[]; for (const x of ['undefined','NaN','[object','could not be drawn','Infinity','null']) if (m.includes(x)) f.push(x+': '+m.substr(Math.max(0,m.indexOf(x)-80),160).replace(/\\n/g,' | ')); return f}""")
                if bad: print(d,t,bad)
                if t=='overview': await pg.screenshot(path=f'{SHOTS}/{d}_{t}.png', full_page=True)
        print('console:', json.dumps(errs[:20], indent=1))
        await b.close()
asyncio.run(main())
