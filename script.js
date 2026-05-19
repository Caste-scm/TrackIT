document.addEventListener('DOMContentLoaded', () => {          //starta il tutto quando c'è il load completo della pagina,    salva nelle variabili i vari getElement...
    const thresholdInput = document.getElementById('delay-threshold');      // soglia ritardo
    const boardType = document.getElementById('board-type');     // arrivo/part
    const stazInput = document.getElementById('staz-input');     // ricerca staz
    const autoBox = document.getElementById('autocomplete-results');       // risultati dell'autocomplete
    const resultsPanel = document.getElementById('results-panel');    //tabellone / dettagli treno
    const resultsContent = document.getElementById('results-content');    //  spazio per inserire tabella treni, timeline etc...
    const resultsTitle = document.getElementById('results-title');     // titolo del pannello 
    const weatherBox = document.getElementById('weather-box');     // box del meteo 

    const stationMap = {};  // dictionary codice --> stazione 

    // INIT
    caricaNews();
    caricaStatistiche();
    renderRecenti();
    setInterval(caricaStatistiche, 60000);

    document.getElementById('theme-toggle').onclick = () => document.body.classList.toggle('dark');    //bottone per il dark mode 
    document.getElementById('close-results').onclick = () => resultsPanel.classList.add('hidden');     // impostare in hidden i result 

    async function caricaNews() {    
        const res = await fetch('/api/news');   //chiama flask   asincronamente con await
        const data = await res.json();
        const ticker = document.getElementById('news-ticker');  
        ticker.innerHTML = data.length > 0
            ? data.map(n => `⚠️ ${n.titolo}: ${n.testo}`).join(' &nbsp;&nbsp;|&nbsp;&nbsp; ')     //inserisce le news nel div html
            : "Circolazione regolare.";
    }

    async function caricaStatistiche() {      //chiama flask, inserisce nell'html il numero di treni circolanti 
        try {
            const res = await fetch('/api/statistiche');
            const data = await res.json();
            if (data.treniCircolanti)
                document.getElementById('circulating-count').innerText = data.treniCircolanti;
        } catch (e) {}
    }

    function decodeWeather(code) {     //convertitore weather_code --> weather
    if (code === 0) return "☀️ Sereno";
    if (code <= 2) return "⛅ Parzialmente nuvoloso";
    if (code === 3) return "☁️ Coperto";
    if (code >= 45 && code <= 48) return "🌫️ Nebbia";
    if (code >= 51 && code <= 65) return "🌧️ Pioggia";
    if (code >= 71 && code <= 77) return "❄️ Neve";
    if (code >= 80 && code <= 82) return "🌦️ Rovesci";
    if (code >= 95) return "⛈️ Temporale";
    return "❓ Sconosciuto";
    }
    // --- METEO (Open-Meteo) ---    (quello di viaggiatreno non dava info nelle singole città )
    async function mostraMeteoStazione(nomeStazione) {
        weatherBox.classList.add('hidden');  //nasconde il box meteo 
        weatherBox.innerHTML = "<em>Caricamento meteo...</em>";
        try {
            const cleanName = nomeStazione.split(' ')[0];    // prende la prima parola es milano cle --> milano
            const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanName)}&count=1&language=it&format=json`);    //ottiene coordinate e nome città 
            const geoData = await geoRes.json();
            if (geoData.results && geoData.results.length > 0) {
                const { latitude, longitude, name } = geoData.results[0];
                const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);    //ottiene info meteo delle coordinate 
                const weatherData = await weatherRes.json();
                const w = weatherData.current_weather;
                const cw = decodeWeather(w.weathercode);   // decode da codice ad effettivo stato meteo 
                weatherBox.innerHTML = `
                    <div class="weather-info">
                        <strong>Meteo a ${name}: ${cw}</strong> - ${w.temperature}°C
                        <span class="weather-meta">(Vento: ${w.windspeed} km/h)</span>
                    </div>`;
                weatherBox.classList.remove('hidden');      //rende il box visibile quado pronto
            }
        } catch (e) {
            console.error("Errore meteo:", e);
        }
    }


    function msToTime(ms) {       // converte timestamp in dato leggibile 
        if (!ms && ms !== 0) return '--';
        const d = new Date(ms);
        const h = String(d.getHours()).padStart(2, '0');
        const m = String(d.getMinutes()).padStart(2, '0');
        return `${h}:${m}`;
    }

    
    stazInput.oninput = async () => {   //ricerca staz con autocomplete 
        const val = stazInput.value;
        if (val.length < 3) { autoBox.innerHTML = ''; return; }  //inizia l'interrogazione dopo che si digitano 3 caratteri 
        const r = await fetch(`/api/stazione/${val}`);
        const data = await r.json();

        autoBox.innerHTML = '';
        data.forEach(s => {  // crea la lista dei result
            
            stationMap[s.codice] = s.nome;// Salva nella mappa per evitare problemi con apostrofi/virgolette nel nome

            const div = document.createElement('div');   
            div.textContent = s.nome;
            div.addEventListener('click', () => getTabellone(s.codice, s.nome));   //shortcut, se si preme fa il fill diretto 
            autoBox.appendChild(div);
        });
    };



    // tabellone stazione 

   window.getTabellone = async (codice, nome) => {
        autoBox.innerHTML = '';
        stazInput.value = nome;
        salvaRecente(nome, codice);  //salva la ricerca nei recenti 
        mostraMeteoStazione(nome);   // fa la chiamata per avere il meteo 

        const tipo = boardType.value;   
        resultsPanel.classList.remove('hidden');
        resultsTitle.innerHTML = `${tipo.toUpperCase()} - ${nome}`;   //nome staz e partenze/arrivi
        resultsContent.innerHTML = "<div class='loader'></div>";

        const threshold = parseInt(thresholdInput.value, 10);    // valore soglia ritardo
        const r = await fetch(`/api/tabellone/${tipo}/${codice}`);    //chiama flask
        const treni = await r.json();

        if (!treni || !treni.length) {     //esce se non ci sono treni 
            resultsContent.innerHTML = "<p>Nessun treno trovato.</p>";
            return;
        }

        //stato del treno 
        let html = `<table><thead><tr>    
            <th>Treno</th>
            <th>${tipo === 'partenze' ? 'Destinazione' : 'Origine'}</th>
            <th>Orario</th>
            <th>Ritardo</th>
            <th>Bin.</th>
            <th>Stato</th> 
        </tr></thead><tbody>`;

        treni.forEach(t => {      //dati di ogni treno in una riga della tabella 
            const ritardo = t.ritardo ?? 0;   //se non c'è ritardo lo setta a 0
            const dest = tipo === 'partenze' ? t.destinazione : t.origine;
            const orario = tipo === 'partenze' ? t.compOrarioPartenza : t.compOrarioArrivo;
            
            //cambia gli status in base al ritardo (per il colore)
            let statusClass = 'status-ok';
            if (ritardo >= threshold) statusClass = 'status-alert';
            else if (ritardo > 0) statusClass = 'status-warn';

            // Recupera il binario programmato
            const binarioProgrammato = (tipo === 'partenze'
                ? t.binarioProgrammatoPartenzaDescrizione
                : t.binarioProgrammatoArrivoDescrizione) || '--';

            // Recupera il binario effettivo (se esiste)
            const binarioEffettivo = tipo === 'partenze' 
                ? t.binarioEffettivoPartenzaDescrizione 
                : t.binarioEffettivoArrivoDescrizione;

            const binario = binarioEffettivo || binarioProgrammato;

            // Se c'è un binario effettivo assegnato, considera il treno "Fermo in stazione"
            let statoTreno = "In transito";
            let badgeClass = "badge-transit";

            if (binarioEffettivo && binarioEffettivo.trim() !== '') {
                statoTreno = "Fermo in stazione";
                badgeClass = "badge-stopped";
            }

            // assegna lo stato sulla tabella 
            html += `<tr>
                <td><strong class="train-badge">${t.compNumeroTreno}</strong></td>
                <td>${dest}</td>
                <td>${orario}</td>
                <td class="${statusClass}">${ritardo > 0 ? '+' + ritardo + "'" : 'NESSUN RITARDO'}</td>
                <td><span class="platform">${binario}</span></td>
                <td><span class="state-badge ${badgeClass}">${statoTreno}</span></td>
            </tr>`;
        });

        resultsContent.innerHTML = html + `</tbody></table>`;  //chiude tabella 
    };

    // ricerca treno 
    document.getElementById('btn-cerca-treno').onclick = async () => {
        const num = document.getElementById('treno-input').value.trim();   //recupera il numero di treno ed esce se nullo 
        if (!num) return;

        weatherBox.classList.add('hidden');     //nasconde il weatherbox
        resultsPanel.classList.remove('hidden');    //mostra il pannello del treno 
        resultsTitle.innerText = `Dettaglio Percorso`;
        resultsContent.innerHTML = "<div class='loader'></div>";     

        const threshold = parseInt(thresholdInput.value, 10);   
        const r = await fetch(`/api/treno/${num}`);    //chiamata a flask
        const data = await r.json();

        if (data.error || !data.fermate) {
            resultsContent.innerHTML = "<p>Treno non trovato nei sistemi.</p>";     //se non trova il treno errore 
            return;
        }

        //header treno con num, stato, origine e dest 
        let html = `
            <div class="train-header-card">
                <h3>Treno: ${data.numeroTreno || num}</h3>
                <p><strong>Stato:</strong> ${data.statoTreno || 'In viaggio'}</p>
                <p><strong>Origine:</strong> ${data.origine || '--'} → <strong>Destinazione:</strong> ${data.destinazione || '--'}</p>
            </div>
            <div class="timeline">`;

        //lista delle fermate 
        data.fermate.forEach(f => {
            const arrProg  = msToTime(f.programmataArrivo  ?? f.arrivo);   //arrivo programmato  (da timestamp ms in ore:min)
            const partProg = msToTime(f.programmataPart    ?? f.partenza);   //partenza programmata 
            const arrEff   = f.arrivoReale   ? msToTime(f.arrivoReale)   : null;
            const partEff  = f.partenzaReale ? msToTime(f.partenzaReale) : null;

            // Ritardo: usa ritardoArrivo se disponibile, altrimenti ritardo generico
            const ritardo = f.ritardoArrivo ?? f.ritardo ?? 0;

            // Una fermata è "passata" se esiste un orario effettivo reale
            const isPassed = !!(f.arrivoReale || f.partenzaReale);
            const timelineClass = isPassed ? 'passed-stop' : 'future-stop';

            //cambia colore in base alla gravita del ritardo 
            let statusClass = 'status-ok';
            if (ritardo >= threshold) statusClass = 'status-alert';
            else if (ritardo > 0) statusClass = 'status-warn';

            // binario prima effettivo, se non c'è --> programmato 
            const binario = f.binarioEffettivoArrivoDescrizione
                || f.binarioProgrammatoArrivoDescrizione
                || '--';

            //output finale 
            html += `<div class="stop ${timelineClass}">
                <div class="stop-content">
                    <div class="stop-info">
                        ${f.stazione}
                        <span class="platform-small">Bin. ${binario}</span>
                    </div>
                    <div class="stop-times">
                        <div>
                            <strong>Arrivo:</strong> ${arrProg}
                            ${arrEff ? `<span class="actual-time">(Eff: ${arrEff})</span>` : ''}
                        </div>
                        <div>
                            <strong>Partenza:</strong> ${partProg}
                            ${partEff ? `<span class="actual-time">(Eff: ${partEff})</span>` : ''}
                        </div>
                    </div>
                </div>
                <div class="stop-delay ${statusClass}">
                    ${ritardo > 0 ? '+' + ritardo + "'" : 'OK'}
                </div>
            </div>`;
        });

        resultsContent.innerHTML = html + `</div>`;
    };

    // stazioni recenti (uso localStorage, che memorizza direttamente sulla memoria del browser)
    function salvaRecente(nome, codice) {  //gli passi nome e cod stazione 
        let rec = JSON.parse(localStorage.getItem('stazioni') || '[]');   //controllo se c'è stazioni, senno uso una lista vuota 
        rec = [{ nome, codice }, ...rec.filter(x => x.codice !== codice)].slice(0, 5);   //sposto la nuova stazione in cima alla lista, elimino duplicati, non piu di 5 elementi in lista
        localStorage.setItem('stazioni', JSON.stringify(rec));   //assegno a stazoni la lista aggiornata
        renderRecenti();   //renderizzo le stazioni 
    }

    function renderRecenti() {
        const div = document.getElementById('recent-stations');   //recupera il div dove deve inserire le stazioni 
        const rec = JSON.parse(localStorage.getItem('stazioni') || '[]');  //recuperiamo i dati dal local storage 
        div.innerHTML = '';
        rec.forEach(s => {
            const chip = document.createElement('div');
            chip.className = 'chip';
            chip.textContent = s.nome;   
            chip.addEventListener('click', () => getTabellone(s.codice, s.nome));   //va diretto al tabellone senza cercare nuovamente
            div.appendChild(chip);  //fa l'append
        });
    }

    const images = document.querySelectorAll(".zoomable");
    const fullscreen = document.getElementById("fullscreen");
    const fullscreenImg = document.getElementById("fullscreen-img");

    images.forEach(img => {
    img.addEventListener("click", () => {
        fullscreen.style.display = "flex";
        fullscreenImg.src = img.src;
    });
    });

    fullscreen.addEventListener("click", () => {
    fullscreen.style.display = "none";
    });

});