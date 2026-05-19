from flask import Flask, jsonify, send_from_directory               # import vari 
import requests                                                 # con request.get(url) si mandano le richieste http all'API
import datetime
import time
import os

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))        #dir dei file di front end per ovviare ai problemi che venivano riscontrati con il percorso relativo 
HTML_DIR = os.path.join(BASE_DIR, 'FE/html')
JS_DIR = os.path.join(BASE_DIR, 'FE/js')
CSS_DIR = os.path.join(BASE_DIR, 'FE/css')
IMG_DIR = os.path.join(BASE_DIR, 'FE/img')

API_BASE = "http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno"      # assegno alla variabile API_BASE l'url che dovrò sempre chiamare per interrogare le API

@app.route('/')
def index(): return send_from_directory(HTML_DIR, 'index.html')    #codice flask, ritorna la homepage 
@app.route('/js/<path:n>')      #<path:n> --> nome del file js
def s_js(n): return send_from_directory(JS_DIR, n)
@app.route('/css/<path:n>')      #<path:n> --> nome del file css
def s_css(n): return send_from_directory(CSS_DIR, n)
@app.route('/img/<path:n>')      #<path:n> --> nome del file img 
def s_img(n): return send_from_directory(IMG_DIR, n)

def pulisci_id(codice):       #sanitize del codice treno dalle lettere iniziali 
    return str(int(codice[1:] if codice.startswith('S') else codice))

def get_now_str():            #formatta il timestamp in modo da poterlo passare all'api 
    return time.strftime("%a %b %d %Y %H:%M:%S GMT+0200")

@app.route('/api/stazione/<query>')     #interrogazione API per stazione (su query andrà l'imput nella casella di ricerca)
def api_stazione(query):
    r = requests.get(f"{API_BASE}/autocompletaStazione/{query}")      #si fa restituire la lista di stazioni che corrispondono 
    res = []
    if r.status_code == 200 and r.text:  
        for line in r.text.strip().split('\n'):       #parsing 
            if '|' in line:
                nome, cod = line.split('|')     #split di n_stazione|codice
                res.append({'nome': nome.strip(), 'codice': cod.strip()})
    return jsonify(res)    #ritorna il risultato in formato JSON

@app.route('/api/tabellone/<tipo>/<codice>')      #interrogazione API,  fornire-->   /tipo(arrivo/part)/cod_stazione
def api_tabellone(tipo, codice):
    url = f"{API_BASE}/{tipo}/{codice}/{get_now_str()}"     #interroga con  tipo/cod_staz/timestamp
    r = requests.get(url)
    if r.status_code != 200 or not r.json():    #check output risposta
        url = f"{API_BASE}/{tipo}/{pulisci_id(codice)}/{get_now_str()}"     #se fallisce riprova con cod sanitized 
        r = requests.get(url)
    return jsonify(r.json() if r.status_code == 200 else [])     #ritorna il risultato in JSON, se ci sono problemi ritorna lista vuota 

@app.route('/api/treno/<numero>')       #interrogazione API treno specifico per dati corsa
def api_treno(numero):
    r1 = requests.get(f"{API_BASE}/cercaNumeroTrenoTrenoAutocomplete/{numero}")     #interroga con il numero di treno fornito
    if '|' not in r1.text: return jsonify({"error": "Non trovato"}), 404           #l'API non restituisce un formato json, ma una str, check per il char |
    info = r1.text.split('|')[1].strip().split('-')       #parsing, --> array [id_treno, staz_origine, timestamp_partenza]
    r2 = requests.get(f"{API_BASE}/andamentoTreno/{info[1]}/{numero}/{info[2]}")    #interroga API     andamentoTreno/staz_origine/id_treno/timestamp_partenza
    return jsonify(r2.json() if r2.status_code == 200 else {})    #ritorna il JSON

@app.route('/api/news')    # interroga API per le news    (possibile problema dell'api, in quanto continua a mostrare le stesse news ogni giorno)
def api_news():
    r = requests.get(f"{API_BASE}/news/0/it")
    return jsonify(r.json() if r.status_code == 200 else [])

@app.route('/api/statistiche')    # interroga API per i treni circolanti attualmente 
def api_statistiche():
    ts = int(time.time() * 1000)    #creazione timestamp in mill
    r = requests.get(f"{API_BASE}/statistiche/{ts}")
    return jsonify(r.json() if r.status_code == 200 else {})

if __name__ == '__main__':
    app.run(debug=True, port=5000)