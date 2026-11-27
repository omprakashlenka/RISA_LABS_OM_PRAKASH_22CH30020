"""End to end checks in a real browser: edits persist, verdicts react, analyst tools work with a mocked model."""
import asyncio, json, re
from playwright.async_api import async_playwright

import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'shots'); os.makedirs(SHOTS, exist_ok=True)
URL = 'file://' + ROOT + '/dist/index.html'
XLSX_LIB = os.environ.get('XLSX_LIB', ROOT + '/vendor/package/dist/xlsx.full.min.js')
XLSX = ROOT + '/../data/Attendee_Dataset_1.xlsx'
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  -> ' + str(detail)[:400]))

M = "(a)=>{const G=window.GC; const m=G.engine.metrics(G.store.ws(), G.store.asOf()); return {spend:m.totals.spend, regs:m.totals.registrants, conf:m.totals.confirmed, vis:m.totals.visitors, ids:m.totals.identified, proj:m.projection.visitors, campaigns:m.campaigns.length}}"
V = "()=>{const G=window.GC; return Object.fromEntries(G.rules.evaluate(G.store.ws(), G.store.asOf(), G.store.overlay().settings.rules).map(v=>[v.campaign_id, v.verdict]))}"

async def nav(pg, t):
    await pg.click(f'#nav button[data-tab={t}]'); await pg.wait_for_timeout(150)

async def change(pg, sel, value):
    await pg.fill(sel, str(value)); await pg.dispatch_event(sel, 'change'); await pg.wait_for_timeout(200)

async def submit(pg):
    await pg.click('#modal-form button[type=submit]'); await pg.wait_for_timeout(300)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_selector('.tiles')
        base = await pg.evaluate(M, 0)
        check('pilot baseline', base['regs'] == 374 and base['conf'] == 319 and base['spend'] == 53000 and base['proj'] == 2113, base)

        # 1 daily edit persists across reload
        await nav(pg, 'campaigns')
        first = pg.locator('input[data-change=daily][data-col=marketing_spend_inr]').first
        old = float(await first.input_value())
        await first.fill(str(int(old) + 1000)); await first.dispatch_event('change'); await pg.wait_for_timeout(300)
        after = await pg.evaluate(M, 0)
        check('daily edit updates spend', after['spend'] == base['spend'] + 1000, after)
        await pg.reload(); await pg.wait_for_selector('#main .card')
        again = await pg.evaluate(M, 0)
        check('edit persists after reload', again['spend'] == base['spend'] + 1000, again)

        # 2 log results with registrations
        await nav(pg, 'campaigns')
        await pg.click('tr[data-id=P3]'); await pg.wait_for_timeout(200)
        await pg.click('button[data-act=log-results]')
        await pg.fill('#modal input[name=regs]', '20'); await pg.fill('#modal input[name=confirmed]', '18'); await pg.fill('#modal input[name=marketing_spend_inr]', '500')
        await submit(pg)
        a2 = await pg.evaluate(M, 0)
        check('log results adds registrations', a2['regs'] == again['regs'] + 20 and a2['conf'] == again['conf'] + 18 and a2['ids'] == again['ids'] + 20, (again, a2))
        # confirmed greater than registrations is refused
        await pg.click('button[data-act=log-results]'); await pg.fill('#modal input[name=regs]', '2'); await pg.fill('#modal input[name=confirmed]', '5'); await submit(pg)
        check('invalid confirmed refused', await pg.locator('#modal.open').count() == 1 and (await pg.evaluate(M, 0))['regs'] == a2['regs'])
        await pg.click('#modal button.ghost[data-act=close-modal]')

        # 3 undo
        await nav(pg, 'data'); await pg.click('button[data-act=undo]'); await pg.wait_for_timeout(300)
        a3 = await pg.evaluate(M, 0)
        check('undo removes logged results', a3['regs'] == again['regs'], a3)

        # 4 campaign create and edit
        await nav(pg, 'campaigns'); await pg.click('button[data-act=new-campaign]')
        await pg.fill('#modal input[name=campaign_name]', 'Hostel Road Show <img src=x onerror=window.__xss=1>'); await pg.fill('#modal input[name=budget_inr]', '5000'); await submit(pg)
        a4 = await pg.evaluate(M, 0)
        check('campaign created', a4['campaigns'] == base['campaigns'] + 1, a4)
        check('markup in names is not executed', not await pg.evaluate('()=>window.__xss'))
        await pg.click('button[data-act=edit-campaign]'); await pg.fill('#modal input[name=target_registrations]', '200'); await submit(pg)
        t = await pg.evaluate("()=>window.GC.store.ws().tables.campaigns.slice(-1)[0].target_registrations")
        check('campaign edit saved', t == 200, t)

        # 5 tasks
        await nav(pg, 'execute')
        n0 = await pg.locator('.task').count()
        await pg.click('button[data-act=new-task]'); await pg.fill('#modal input[name=title]', 'Print gate signage'); await pg.fill('#modal input[name=due_date]', '2027-02-02'); await submit(pg)
        check('task added', await pg.locator('.task').count() == n0 + 1)
        check('overdue task flagged', await pg.locator('.task.late', has_text='Print gate signage').count() == 1)
        sel = pg.locator('.task', has_text='Print gate signage').locator('select')
        await sel.select_option('done'); await pg.wait_for_timeout(300)
        check('status move clears overdue', await pg.locator('.task.late', has_text='Print gate signage').count() == 0)
        await pg.locator('.task', has_text='Print gate signage').locator('button[data-act=del-task]').click(); await submit(pg)
        check('task deleted', await pg.locator('.task').count() == n0)

        # 6 verdict to task and decision
        await nav(pg, 'decide')
        v0 = await pg.evaluate(V)
        check('pilot verdicts', v0.get('P1') == 'change' and v0.get('P2') == 'change' and v0.get('P3') == 'wait' and v0.get('P5') == 'stop' and v0.get('P6') == 'scale', v0)
        await pg.click('.vcard button[data-act=task-from-verdict][data-id=P5]'); await submit(pg)
        has = await pg.evaluate("()=>window.GC.store.ws().tables.tasks.some(t=>t.source==='decision rule' && t.campaign_id==='P5' && t.priority==='high')")
        check('task created from verdict', has)
        await pg.click('.vcard button[data-act=record-decision][data-id=P5]'); await pg.select_option('#modal select[name=status]', 'paused'); await submit(pg)
        st = await pg.evaluate("()=>[window.GC.store.ws().tables.campaigns.find(c=>c.campaign_id==='P5').status, window.GC.store.ws().tables.decisions.length]")
        check('decision recorded and status set', st[0] == 'paused' and st[1] == 2, st)

        # 7 thresholds react
        await change(pg, 'input[data-fkey=rl-social-stop]', 400)
        v1 = await pg.evaluate(V)
        check('threshold change flips verdict', v1['P5'] == 'change', v1)
        await pg.click('button[data-act=rules-reset]'); await pg.wait_for_timeout(200)
        check('threshold reset', (await pg.evaluate(V))['P5'] == 'stop')

        # 8 simulator
        await change(pg, 'input[data-fkey=sim-budget]', 200000)
        txt = await pg.locator('#main').inner_text()
        check('simulator at 2 lakh', '2,016' in txt)
        await pg.click('button[data-act=sim-apply]'); await submit(pg)
        buds = await pg.evaluate("()=>Object.fromEntries(window.GC.store.ws().tables.campaigns.map(c=>[c.campaign_id,c.budget_inr]))")
        check('budgets applied', buds['P5'] == 0 and 15000 <= buds['P2'] <= 16500, buds)
        await pg.click('button[data-act=sim-reset]'); await pg.wait_for_timeout(150)
        await pg.locator('input[data-fkey=off-squads]').check(); await pg.wait_for_timeout(200)
        check('simulator without squads', '1,922' in await pg.locator('#main').inner_text())

        # 9 priority and drivers
        await change(pg, 'input[data-fkey=pr-c-social]', 1)
        check('priority reacts', await pg.evaluate("()=>!!window.GC.store.overlay().settings.priority"))
        await pg.click('button[data-act=priority-reset]')
        await nav(pg, 'plan')
        check('plan base and stretch', '2,753' in await pg.locator('#main').inner_text() and '4,462' in await pg.locator('#main').inner_text())
        await change(pg, 'input[data-fkey="dr-base-squads.colleges"]', 25)
        txt = await pg.locator('#main').inner_text()
        check('driver edit recalculates', 'Drivers have been edited' in txt and 'Base · 2,753' not in txt)
        await pg.click('button[data-act=drivers-reset]'); await pg.wait_for_timeout(200)
        check('driver reset', 'Base · 2,753' in await pg.locator('#main').inner_text())

        # 10 data table edit, target edit, export, reset
        await nav(pg, 'data'); await pg.select_option('select[data-change=table]', 'campaigns'); await pg.wait_for_timeout(200)
        await pg.click('button[data-act=row-edit][data-id=P2]'); await pg.fill('#modal input[name=budget_inr]', '81000'); await submit(pg)
        check('row edit', await pg.evaluate("()=>window.GC.store.ws().tables.campaigns.find(c=>c.campaign_id==='P2').budget_inr") == 81000)
        await pg.click('button[data-act=row-edit][data-id=P2]'); await pg.fill('#modal input[name=budget_inr]', 'abc'); await submit(pg)
        check('non number refused', await pg.locator('#modal.open').count() == 1)
        await pg.click('#modal button.ghost[data-act=close-modal]')
        async with pg.expect_download() as dl:
            await pg.click('button[data-act=export-json]')
        path = await (await dl.value).path(); exported = json.load(open(path))
        check('export json', len(exported['tables']['campaigns']['rows']) == 7)
        async with pg.expect_download() as dl:
            await pg.click('button[data-act=export-csv]')
        check('export csv', 'campaign_id' in open(await (await dl.value).path()).read())
        await nav(pg, 'overview'); await pg.click('button[data-act=edit-target]'); await pg.fill('#modal input[name=unique_external_visitors_goal]', '3000'); await submit(pg)
        check('target edit', '3,000' in await pg.locator('#main').inner_text())
        await nav(pg, 'data'); await pg.click('button[data-act=reset-ask]'); await submit(pg)
        r = await pg.evaluate(M, 0)
        check('reset restores original', r == base, (r, base))

        # 11 import exported json
        await pg.set_input_files('input[data-change=import]', {'name': 'edited.json', 'mimeType': 'application/json', 'buffer': json.dumps(exported).encode()})
        await pg.wait_for_timeout(1500)
        ws = await pg.evaluate('()=>window.GC.store.wsId'); r = await pg.evaluate(M, 0)
        check('json import opens imported workspace', ws == 'imported' and r['campaigns'] == 7, (ws, r))
        for t in ['overview', 'campaigns', 'diagnose', 'decide', 'execute', 'plan', 'data']:
            await nav(pg, t)
            check('imported view ' + t, 'could not be drawn' not in await pg.locator('#main').inner_text())

        # 12 import the provided workbook through the Excel reader (library served locally)
        async def lib(route):
            await route.fulfill(path=XLSX_LIB, content_type='application/javascript')
        await ctx.route('**/cdnjs.cloudflare.com/**', lib)
        await nav(pg, 'data'); await pg.set_input_files('input[data-change=import]', XLSX)
        await pg.wait_for_timeout(6000)
        r = await pg.evaluate(M, 0)
        check('xlsx import matches provided numbers', r['regs'] == 2800 and r['conf'] == 2500 and r['vis'] == 2050 and r['spend'] == 274000 and r['ids'] == 3625, (r, await pg.locator('#toast').inner_text()))
        await pg.set_input_files('input[data-change=import]', {'name': 'bad.json', 'mimeType': 'application/json', 'buffer': b'{"tables":{"campaigns":{"cols":["campaign_id"],"rows":[["X"]]}}}'})
        await pg.wait_for_timeout(600)
        check('bad import refused with reason', 'Import failed' in await pg.locator('#toast').inner_text())
        await pg.select_option('select[data-change=workspace]', 'actuals2025'); await pg.wait_for_timeout(400)
        r = await pg.evaluate(M, 0)
        check('2025 workspace numbers', r['regs'] == 2800 and r['vis'] == 2050 and r['spend'] == 274000, r)

        # 13 analyst with a mocked Gemini endpoint
        calls = []
        async def gem(route):
            body = json.loads(route.request.post_data)
            calls.append(body)
            last = body['contents'][-1]['parts']
            if 'text' in last[0]:
                q = last[0]['text'].split('\n')[-1]
                if 'task' in q.lower():
                    parts = [{'functionCall': {'name': 'get_state', 'args': {'section': 'decisions'}, 'id': 'a1'}}, {'functionCall': {'name': 'propose_action', 'args': {'action': 'create_task', 'title': 'Pause paid social', 'campaign_id': 'P5', 'due_date': '2027-02-09', 'priority': 'high', 'notes': 'Above stop line'}, 'id': 'a2'}}]
                else:
                    parts = [{'functionCall': {'name': 'query_records', 'args': {'table': 'registrations', 'group_by': ['campaign_name'], 'metrics': [{'op': 'count'}]}, 'id': 'q1'}}, {'functionCall': {'name': 'calculate', 'args': {'expression': '14200/46'}, 'id': 'q2'}}, {'functionCall': {'name': 'segment_attendance', 'args': {'field': 'gender'}, 'id': 'q3'}}]
            else:
                parts = [{'text': '**Done.** | not a table\n\n| a | b |\n|---|---|\n| 1 | <script>window.__xss=2</script> |'}]
            await route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body=json.dumps({'candidates': [{'content': {'role': 'model', 'parts': parts}}]}))
        await ctx.route('**/generativelanguage.googleapis.com/**', gem)
        await pg.select_option('select[data-change=workspace]', 'pilot2027'); await pg.wait_for_timeout(300)
        await nav(pg, 'execute'); n0 = await pg.locator('.task').count()
        await pg.click('.ai-btn'); await pg.wait_for_timeout(300)
        check('analyst asks for connection', await pg.locator('#gem-key').count() == 1)
        await pg.fill('#gem-key', 'test-key-not-real'); await pg.click('button[data-act=chat-save]')
        await pg.fill('#chat-input', 'Create a task for the weakest campaign'); await pg.click('#chat-send'); await pg.wait_for_selector('.proposal', timeout=8000)
        check('nothing changes before confirm', await pg.evaluate("()=>window.GC.store.ws().tables.tasks.length") == 12)
        await pg.click('button[data-act=prop-confirm]'); await pg.wait_for_timeout(400)
        check('confirm creates task on board', await pg.locator('.task').count() == n0 + 1 and await pg.evaluate("()=>window.GC.store.ws().tables.tasks.some(t=>t.title==='Pause paid social' && t.source==='AI analyst')"))
        await pg.fill('#chat-input', 'What is the show up rate by gender?'); await pg.keyboard.press('Enter') if False else await pg.click('#chat-send'); await pg.wait_for_timeout(1500)
        second = calls[-1]
        flat = json.dumps(second)
        check('confirmation note reaches the model', 'App note: User confirmed' in flat)
        resp = [x['functionResponse'] for x in second['contents'][-1]['parts'] if 'functionResponse' in x]
        check('tool results returned', len(resp) == 3 and resp[1]['response']['result']['result'] == 308.6957, resp[1:2])
        check('unrecorded field reported as error or unavailable', 'error' in json.dumps(resp[2]['response']), resp[2])
        check('reply markup escaped', not await pg.evaluate('()=>window.__xss') and await pg.locator('#chat-log table').count() >= 1)
        check('evidence trail shown', await pg.locator('#chat-log .evidence').count() >= 2)
        await pg.reload(); await pg.wait_for_selector('#main .card'); await pg.click('.ai-btn'); await pg.wait_for_timeout(300)
        check('chat persists after reload', await pg.locator('#chat-log .msg.user').count() == 2)
        await pg.screenshot(path=SHOTS + '/analyst.png')

        # 14 mobile layout
        m = await b.new_page(viewport={'width': 390, 'height': 844})
        m.on('pageerror', lambda e: errs.append(str(e)))
        await m.goto(URL); await m.wait_for_selector('.tiles')
        for t in ['overview', 'campaigns', 'diagnose', 'decide', 'execute', 'plan', 'data']:
            await nav(m, t)
            ov = await m.evaluate("()=>document.documentElement.scrollWidth - window.innerWidth")
            check('mobile no sideways scroll ' + t, ov <= 2, ov)
            if t in ('overview', 'plan', 'decide'): await m.screenshot(path=f'{SHOTS}/m_{t}.png', full_page=True)
        # dark theme render
        d = await b.new_page(viewport={'width': 1360, 'height': 900}, color_scheme='dark')
        await d.goto(URL); await d.wait_for_selector('.tiles'); await d.screenshot(path=SHOTS + '/dark.png')

        errs = [e for e in errs if 'Import' not in e and 'bad.json' not in e and 'lacks column' not in e and 'missing or empty' not in e]
        check('no script errors', not errs, errs[:5])
        await b.close()
    bad = [r for r in results if not r[1]]
    print(f'\n{len(results) - len(bad)} passed, {len(bad)} failed')

asyncio.run(main())
