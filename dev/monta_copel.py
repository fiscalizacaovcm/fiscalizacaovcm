"""Monta a tela de Obras que abre dentro do app de Assinaturas (pasta copel/): um arquivo só, mais as bibliotecas.
Uso: python3 dev/monta_copel.py <pasta de saída> <pasta com pdf.min.js e pdf.worker.min.js>"""
import re, os, sys, json, base64, hashlib, shutil
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = sys.argv[1]; PDFJS = sys.argv[2]
ler = lambda p: open(os.path.join(R, p), encoding='utf-8').read()
shutil.rmtree(D, ignore_errors=True); os.makedirs(D + '/lib')
b64 = lambda p: base64.b64encode(open(os.path.join(R, p), 'rb').read()).decode()
css = ler('css/app.css'); lf = ler('vendor/leaflet/leaflet.css')
css = css.replace('../assets/fonte/atkinson-next.woff2', 'data:font/woff2;base64,' + b64('assets/fonte/atkinson-next.woff2'))
lf = re.sub(r'url\((images/[\w-]+\.png)\)', lambda m: f"url(data:image/png;base64,{b64('vendor/leaflet/' + m.group(1))})" if os.path.exists(os.path.join(R, 'vendor/leaflet/' + m.group(1))) else 'none', lf)
h = ler('index.html')
h = re.sub(r'<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n', '', h)
h = h.replace('<link rel="stylesheet" href="css/app.css">', '<style>\n' + lf + '\n' + css + '\n</style>')
def js(m):
    n = m.group(1)
    if n == 'config.js': return '<script>window.FISC_CONFIG = "__CONFIG__";</script>'
    t = ler(n); assert '</script' not in t.lower() and '<!--' not in t, n
    return '<script>\n' + t + '\n</script>'
h = re.sub(r'<script src="([^"]+)"></script>', js, h)
assert h.count('"__CONFIG__"') == 1 and 'url(../' not in h and '<script src' not in h and '<link' not in h
libs = {'pdf': PDFJS + '/pdf.min.js', 'pdfw': PDFJS + '/pdf.worker.min.js', 'pdflib': R + '/pdf-lib.min.js', 'jsqr': R + '/jsqr.min.js', 'leaflet': R + '/vendor/leaflet/leaflet.js', 'municipios': R + '/vendor/municipios-pr.js', 'three': R + '/vendor/three/three.min.js'}
H = {}
for k, p in libs.items():
    b = open(p, 'rb').read(); open(f'{D}/lib/{k}.js', 'wb').write(b); H[k] = hashlib.sha256(b).hexdigest()[:12]
divs = [{'pref': m[0], 'sigla': m[1], 'url': m[2], 'link': 'https://fiscalizacaovcm.github.io/fiscalizacaovcm/'} for m in re.findall(r"(\w+): \{ sigla: '(\w+)', url: '(https[^']+)' \}", ler('config.js'))]
assert divs
v = re.search(r"VERSAO_APP = '([^']+)'", h).group(1) + '-' + hashlib.sha256(h.encode()).hexdigest()[:8]
open(D + '/obras.html', 'w', encoding='utf-8').write(h)
open(D + '/versao.json', 'w', encoding='utf-8').write(json.dumps({'versao': v, 'libs': H, 'divisoes': divs}, ensure_ascii=False, indent=1))
print(v, len(h) // 1024, 'KB')
