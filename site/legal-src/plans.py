# Plan comparison table, shared by the landing (site/index.html, between the plans:start/end markers)
# and the pricing page (site/precios.html). Edit prices and rows here, then run: python3 site/legal-src/build.py
# Prices must match the live Paddle prices and the PAY_*_LABEL vars in Cloudflare.

# Joaquin 2026-12-16. The monthly price is shown big; the yearly option small underneath.
PRICES = {'basic': ('1.99', '14.99'), 'plus': ('2.99', '24.99'), 'pro': ('4.99', '39.99')}  # (month, year)
BASIC_MONTH, BASIC_YEAR = PRICES['basic']
FOUNDER_YEAR = '19.99'
# The founder pass sells only in the launch month. Keep FOUNDER_UNTIL equal to the Cloudflare var FOUNDER_UNTIL
# (functions/api/pay.js): after it, the app stops selling it and these pages hide the Founder column by themselves.
FOUNDER_UNTIL = '2027-02-01T06:00:00Z'  # end of January 31 in Mexico City
PRESALE_END_ES, PRESALE_END_EN = '31 de enero', 'January 31'

def per_month(year):
    return f'{round(float(year) / 12 + 1e-9, 2):.2f}'

Y, N = 'y', 'n'  # check / dash; any other value is a short note shown in the cell
# Feature ladder (Joaquin 2026-12-17): Basic = reader; Plus = reader + cloud + basic AI; Pro = cloud + full AI.
# Keep in step with functions/_lib/limits.js (AI allowance and cloud GB per plan).
TASTE = ('Una probadita', 'A taste')
# AI credits (Joaquin 2026-12-19): keep in step with functions/_lib/credits.js (PLAN_CREDITS, CREDIT_COST, PACKS).
CREDITS = {'free': 20, 'plus': 20, 'pro': 150, 'founder': 75}
COST = {'translate': 1, 'voice': 4, 'card': 5}
PACKS = [(200, '4.99'), (450, '9.99')]
def _cr(n, trial=False):
    return (f'{n} en total', f'{n} in total') if trial else (f'{n} al mes', f'{n} a month')

# columns: trial, basic, plus, pro. The founder pass is a separate offer under the table (founder_promo),
# so its yearly price does not sit next to the monthly ones (Joaquin 2026-12-16).
ROWS = [
    (('El lector completo en el navegador: tus PDF, CBZ y CBR', 'The full reader in your browser: your PDF, CBZ and CBR files'), [Y, Y, Y, Y]),
    (('Todos los modos: página, doble página, viñeta por viñeta y scroll infinito', 'Every mode: page, two-page spread, panel by panel and infinite scroll'), [Y, Y, Y, Y]),
    (('Series, listas, progreso y sincronización entre tus equipos', 'Series, lists, progress and sync across your devices'), [Y, Y, Y, Y]),
    (('Temas Cyberpunk, Minimalista y Villanos', 'Cyberpunk, Minimal and Villains themes'), [Y, Y, Y, Y]),
    (('Temas Heroes y Pulp', 'Heroes and Pulp themes'), [Y, N, Y, Y]),
    (('Biblioteca privada en la nube: tus propios archivos en cualquier equipo', 'Private cloud library: your own files on any device'), [N, N, ('20 GB', '20 GB'), ('100 GB', '100 GB')]),
    (('IA básica: identifica tus cómics y explica páginas y citas', 'Basic AI: identifies your comics and explains pages and quotes'), [TASTE, N, Y, Y]),
    # Read aloud (PR 103): books with the device voice on any plan.
    (('Modo libros y libros leídos en voz alta con la voz de tu dispositivo', 'Books mode, and books read aloud with your device voice'), [Y, Y, Y, Y]),
    # AI credits: translation, Pulp voices and issue cards spend them; packs work on any plan.
    ((f'Créditos de IA: traducir una página ({COST["translate"]}), escucharla con las voces Pulp: narrador, hombre y mujer ({COST["voice"]}) y la ficha de un número ({COST["card"]})',
      f'AI credits: translate a page ({COST["translate"]}), hear it with the Pulp voices: narrator, man and woman ({COST["voice"]}) and an issue card ({COST["card"]})'),
     [_cr(CREDITS['free'], True), N, _cr(CREDITS['plus']), _cr(CREDITS['pro'])]),
    ((f'Paquetes de créditos: {PACKS[0][0]} por US${PACKS[0][1]} o {PACKS[1][0]} por US${PACKS[1][1]}, duran 12 meses',
      f'Credit packs: {PACKS[0][0]} for US${PACKS[0][1]} or {PACKS[1][0]} for US${PACKS[1][1]}, they last 12 months'), [Y, Y, Y, Y]),
]

def _b(es, en):
    return f'<span class="es">{es}</span><span class="en">{en}</span>'

def _cell(v):
    if v == Y:
        return '<span class="ck" role="img" aria-label="Sí"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>'
    if v == N:
        return '<span class="no" role="img" aria-label="No">–</span>'
    return f'<span class="nt">{_b(*v)}</span>'

def _paid(key, name):
    # the real monthly price big and first; the yearly option small underneath (Joaquin 2026-12-16)
    m, y = PRICES[key]
    return ('', name, f'<small>US$</small>{m}<small>{_b("/mes", "/mo")}</small>',
            f'<span class="fx" data-usd="{m}" data-per="mo" hidden></span>'
            + '<span class="lg">' + _b(f'o US${y} al año (US${per_month(y)}/mes)', f'or US${y} a year (US${per_month(y)}/mo)') + '</span>'
            + '<span class="sm">' + _b(f'o US${y} al año', f'or US${y} a year') + '</span>')

def table(app_url='https://app.pulpreader.com/'):
    start = f'<a class="cbtn ghost" href="{app_url}" target="_blank" rel="noopener">{_b("Empieza", "Start")}</a>'
    cols = [
        ('', _b('Prueba', 'Trial'), '<small>US$</small>0', _b('7 días o 10 cómics', '7 days or 10 comics'),
         f'<a class="cbtn ghost" href="{app_url}" target="_blank" rel="noopener">{_b("Pruébalo", "Try it")}</a>'),
        _paid('basic', _b('Básico', 'Basic')) + (start,),
        # Plus is the plan we most want to sell: highlighted, with the filled button (Joaquin 2026-12-17)
        ('hl',) + _paid('plus', 'Plus')[1:] + (f'<a class="cbtn" href="{app_url}" target="_blank" rel="noopener">{_b("Empieza", "Start")}</a>',),
        _paid('pro', 'Pro') + (start,),
    ]
    head = '<tr><th class="ft" scope="col"><span class="vh">' + _b('Qué incluye', 'What you get') + '</span></th>' + ''.join(
        f'<th scope="col" class="{c}"><span class="pn">{name}</span><span class="pp">{price}</span><span class="pd">{desc}</span></th>'
        for c, name, price, desc, _ in cols) + '</tr>'
    body = ''.join(
        '<tr><th scope="row" class="ft">' + _b(*label) + '</th>' + ''.join(
            f'<td class="{cols[i][0]}">{_cell(v)}</td>' for i, v in enumerate(vals)) + '</tr>'
        for label, vals in ROWS)
    foot = '<tr class="cta"><td class="ft"></td>' + ''.join(f'<td class="{c}">{btn}</td>' for c, _, _, _, btn in cols) + '</tr>'
    return (FX_BAR + '<div class="cmp"><table>' + f'<caption class="vh">{_b("Comparación de planes de Pulp Reader", "Pulp Reader plan comparison")}</caption>'
            + f'<thead>{head}</thead><tbody>{body}{foot}</tbody></table></div>' + founder_promo(app_url) + CLOSE_JS + FX_JS)

def founder_promo(app_url):
    items = [(f'{CREDITS["founder"]} créditos de IA al mes: traducción de globos, voces Pulp y fichas', f'{CREDITS["founder"]} AI credits a month: balloon translation, Pulp voices and issue cards'),
             ('La IA básica, todos los temas y 20 GB de nube privada', 'The basic AI, every theme and 20 GB of private cloud'),
             ('Tu precio congelado mientras sigas suscrito', 'Your price locked while you stay subscribed'),
             ('Las novedades antes que nadie', 'New features before anyone else'),
             ('Si cancelas tras el primer año, el lector es tuyo para siempre', 'Cancel after year one and the reader is yours forever')]
    return ('<div class="fpromo fo"><div class="fpl">'
            + f'<span class="fpk">{_b(f"Oferta de lanzamiento · solo hasta el {PRESALE_END_ES}", f"Launch offer · only until {PRESALE_END_EN}")}</span>'
            + f'<span class="fpn">{_b("Pase de fundador", "Founder pass")}</span>'
            + f'<span class="fpp"><small>US$</small>{FOUNDER_YEAR}<small>{_b(" al año", " a year")}</small></span>'
            + f'<span class="fx" data-usd="{FOUNDER_YEAR}" data-per="yr" hidden></span>'
            + f'<span class="fpd">{_b(f"Un solo pago al año, equivale a US${per_month(FOUNDER_YEAR)} al mes", f"One payment a year, equals US${per_month(FOUNDER_YEAR)} a month")}</span>'
            + '</div><div class="fpr"><ul>' + ''.join(f'<li>{_b(*t)}</li>' for t in items) + '</ul>'
            + f'<a class="cbtn" href="{app_url}#fundador" target="_blank" rel="noopener">{_b("Hazte fundador", "Become a founder")}</a></div></div>')

# After FOUNDER_UNTIL every element with class "fo" (the founder offer, founder-only lines) hides itself and
# elements with class "fc" (shown only once the founder pass closed) appear.
CLOSE_JS = ('<script>if(Date.now()>Date.parse("' + FOUNDER_UNTIL + '"))document.documentElement.classList.add("fclosed")</script>')

# Prices in the visitor's currency (Joaquin 2026-12-19). We always charge in US$ through Paddle; the converted amount is
# only a guide, with the day's rate from functions/api/fx.js (ExchangeRate-API). The currency starts as the one of the
# visitor's country (Cloudflare tells /api/fx), USD otherwise. Nothing is stored. Without /api/fx the bar stays hidden.
FX_BAR = ('<div class="fxbar" id="fxBar" hidden><label for="fxSel">' + _b('Ver precios en', 'Show prices in') + '</label> <select id="fxSel"></select>'
          + '<p class="fxn" id="fxNote" hidden></p></div>')
FX_JS = r"""<script>(function(){var S=document.getElementById('fxSel'),B=document.getElementById('fxBar'),N=document.getElementById('fxNote');if(!S||!window.fetch||!window.Intl)return;
var C={MX:'MXN',AR:'ARS',CO:'COP',CL:'CLP',PE:'PEN',BR:'BRL',UY:'UYU',GT:'GTQ',CR:'CRC',DO:'DOP',BO:'BOB',PY:'PYG',HN:'HNL',NI:'NIO',GB:'GBP',CA:'CAD',ES:'EUR',DE:'EUR',FR:'EUR',IT:'EUR',PT:'EUR',NL:'EUR',BE:'EUR',AT:'EUR',IE:'EUR',FI:'EUR',GR:'EUR',LU:'EUR',SK:'EUR',SI:'EUR',EE:'EUR',LV:'EUR',LT:'EUR',HR:'EUR',CY:'EUR',MT:'EUR'},R=null,D='';
function lg(){return document.documentElement.lang==='en'?'en':'es'}
function num(v){var big=v>=100;return new Intl.NumberFormat(lg()==='en'?'en-US':'es-MX',{maximumFractionDigits:big?0:2,minimumFractionDigits:big?0:2}).format(v)}
function nm(c){try{var n=new Intl.DisplayNames([lg()],{type:'currency'}).of(c);return c+' · '+n.charAt(0).toUpperCase()+n.slice(1)}catch(e){return c}}
function opts(){var v=S.value;S.innerHTML='';Object.keys(R).forEach(function(c){var o=document.createElement('option');o.value=c;o.textContent=nm(c);S.appendChild(o)});if(v)S.value=v}
function day(){try{return new Intl.DateTimeFormat(lg()==='en'?'en-US':'es-MX',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(D+'T12:00:00Z'))}catch(e){return D}}
function show(){var c=S.value,r=R[c],on=c!=='USD'&&r;document.querySelectorAll('.fx').forEach(function(e){if(!on){e.hidden=true;return}var y=e.getAttribute('data-per')==='yr',en=lg()==='en';e.textContent='≈ '+num(+e.getAttribute('data-usd')*r)+' '+c+(y?(en?' a year':' al año'):(en?'/mo':'/mes'));e.hidden=false});
N.hidden=!on;if(on)N.textContent=lg()==='en'?'Approximate, at the exchange rate of '+day()+' (ExchangeRate-API). We always charge in US dollars; your bank or card converts it and may add a fee.':'Aproximado, con el tipo de cambio del '+day()+' (ExchangeRate-API). Siempre cobramos en dólares; tu banco o tarjeta hace la conversión y puede cobrar una comisión.'}
fetch('/api/fx').then(function(r){return r.ok?r.json():null}).then(function(j){if(!j||!j.rates||!j.rates.USD)return;R=j.rates;D=j.date||'';opts();var c=C[j.country];S.value=c&&R[c]?c:'USD';B.hidden=false;show();S.addEventListener('change',show);
new MutationObserver(function(){opts();show()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})}).catch(function(){})})()</script>"""

# Needs --card --line --mut --ink --pk --yl --cy from the page.
CSS = '''
.fc{display:none!important}.fclosed .fc{display:revert!important}.fclosed .fo{display:none!important}
.vh{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.cmp{max-width:1000px;margin:26px auto 0;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:8px 8px 14px;overflow:hidden}
.cmp table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;text-align:center}
.cmp th,.cmp td{padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:middle;font-size:15px;line-height:1.35}
.cmp tr:last-child td{border-bottom:0}
.cmp .ft{width:32%;text-align:left;color:#d7dcf3;font-weight:600;padding-left:14px}
.cmp thead th{vertical-align:bottom;padding-top:18px;padding-bottom:14px}
.cmp .pn{display:block;font-weight:800;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut)}
.cmp .pp{display:block;font-weight:900;font-size:24px;line-height:1.1;color:#fff;margin:6px 0 4px;white-space:nowrap}
.cmp .pp small{font-size:.62em;font-weight:800;margin-right:1px}.cmp .pp small+small,.cmp .pp small:last-child{font-size:.5em;color:var(--mut);margin-left:1px}
.cmp .pd{display:block;font-size:12.5px;line-height:1.3;color:var(--mut);font-weight:600}
.cmp .hl{background:#ff3fb412;border-left:1px solid #ff3fb466;border-right:1px solid #ff3fb466}
.cmp thead .hl{border-top:1px solid #ff3fb466;border-radius:16px 16px 0 0}.cmp thead .hl .pn{color:var(--pk)}.cmp thead .hl .pp{color:var(--yl)}
.cmp tr.cta .hl{border-bottom:1px solid #ff3fb466;border-radius:0 0 16px 16px}
.cmp .soon{opacity:.62}.cmp thead .soon .pp{font-size:20px;color:var(--cy)}
.cmp .ck{display:inline-flex;width:26px;height:26px;border-radius:50%;background:#3ef3ff1c;align-items:center;justify-content:center}
.cmp .ck svg{width:17px;height:17px;fill:none;stroke:var(--cy);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.cmp .hl .ck{background:#ff3fb422}.cmp .hl .ck svg{stroke:var(--pk)}
.cmp .no{color:#5a6190;font-weight:700}
.cmp .pd .sm{display:none}
.cmp .nt{font-size:13px;font-weight:700;color:#d7dcf3}
.cmp tr.cta td{padding-top:16px;padding-bottom:16px}
.cmp .cbtn{display:inline-block;padding:10px 14px;border-radius:99px;background:var(--pk);color:#fff;font-weight:800;font-size:14px;line-height:1.15;text-decoration:none}
.cmp .cbtn.ghost{background:none;border:1px solid var(--line);color:var(--ink)}
.cmp .cbtn.off{background:none;color:var(--mut);border:1px dashed var(--line);font-weight:700;cursor:default}
.fpromo{max-width:1000px;margin:56px auto 0;display:grid;grid-template-columns:1fr 1.25fr;gap:26px;align-items:center;padding:26px 28px;border-radius:22px;border:1px solid #ff3fb466;background:linear-gradient(135deg,#ff3fb414,#3ef3ff0d)}
.fpromo .fpl{display:flex;flex-direction:column;gap:6px;text-align:left}
.fpromo .fpk{font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--pk)}
.fpromo .fpn{font-size:26px;font-weight:900;color:#fff;line-height:1.1}
.fpromo .fpp{font-size:30px;font-weight:900;color:var(--yl);line-height:1.1}.fpromo .fpp small{font-size:.5em;margin-right:1px}.fpromo .fpp small:last-child{color:var(--mut);margin-left:4px}
.fpromo .fpd{font-size:13px;color:var(--mut);font-weight:600}
.fpromo ul{margin:0 0 16px;padding-left:18px;text-align:left;color:#d7dcf3;font-size:15px;line-height:1.45}.fpromo li{margin:4px 0}
.fpromo .cbtn{display:inline-block;padding:12px 24px;border-radius:99px;background:var(--pk);color:#fff;font-weight:800;font-size:15px;line-height:1.15;text-decoration:none}
.fxbar{max-width:1000px;margin:22px auto 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 10px;font-size:14px;font-weight:700;color:#d7dcf3}
.fxbar select{font:700 14px/1.2 inherit;font-family:inherit;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:99px;padding:7px 12px;max-width:100%}
.fxbar select:focus-visible{outline:2px solid var(--cy);outline-offset:2px}
.fxbar .fxn{flex-basis:100%;margin:0;text-align:center;font-size:12.5px;font-weight:600;color:var(--mut)}
.cmp .fx{display:block;font-size:12.5px;font-weight:800;color:var(--cy);margin:-2px 0 3px;white-space:nowrap}.cmp .fx[hidden],.fpromo .fx[hidden]{display:none}
.fpromo .fx{font-size:14px;font-weight:800;color:var(--cy)}
@media (max-width:760px){
 .fpromo{grid-template-columns:1fr;gap:14px;margin-top:40px;padding:20px 18px;border-radius:16px}.fpromo .fpn{font-size:22px}.fpromo .fpp{font-size:26px}.fpromo ul{font-size:14px}.fpromo .cbtn{display:block;text-align:center;padding:12px;font-size:15px;border-radius:99px}
 .cmp{border-radius:16px;padding:2px 0 8px;margin-left:-6px;margin-right:-6px}
 .cmp th,.cmp td{padding:9px 3px;font-size:12.5px}
 .cmp .ft{width:25%;padding-left:8px;font-size:12.5px}
 .cmp .pd .lg{display:none}.cmp .pd .sm{display:inline}.cmp .pp small+small,.cmp .pp small:last-child{display:block;font-size:9px;margin:0}
 .cmp .fx{font-size:10px;white-space:normal}.cmp .pn{font-size:10px;letter-spacing:.03em}.cmp .pp{font-size:17px}.cmp thead .soon .pp{font-size:14px}.cmp .pd{font-size:10.5px}
 .cmp .ck{width:21px;height:21px}.cmp .ck svg{width:14px;height:14px}
 .cmp .nt{font-size:11px}
 .cmp .cbtn{display:block;padding:8px 2px;font-size:11px;border-radius:10px;white-space:normal}
 .cmp .cbtn.off{display:none}
 .cmp .ft{font-size:12px}
 .cmp .pp small{display:block;font-size:10px;margin:0}
}
'''
