// ================================================================
//  app.js — Logika utama TaniCuaca
// ================================================================

let currentWeatherData = null;
let currentAreaCode    = null;
let currentAreaName    = null;
let lastLoadedCode     = null;   // mencegah load dobel
let isLoading          = false;
let messageHistory     = [];

// ── Init dropdown provinsi ──────────────────────────────────────
(function init() {
  const sel = document.getElementById("province-sel");
  PROVINCES.forEach(function(p) {
    const opt = document.createElement("option");
    opt.value = p.code;
    opt.textContent = p.name;
    sel.appendChild(opt);
  });
})();

// ── Ganti provinsi → isi dropdown kecamatan ────────────────────
function onProvinceChange(val) {
  const areaSel = document.getElementById("area-sel");
  const loadBtn = document.getElementById("load-btn");
  const badge   = document.getElementById("area-code-badge");
  areaSel.innerHTML = '<option value="">— Pilih Kecamatan —</option>';
  areaSel.style.display = "none";
  loadBtn.style.display  = "none";
  badge.style.display    = "none";
  currentAreaCode = null;
  if (!val) return;

  const prov = PROVINCES.find(function(p) { return p.code === val; });
  if (!prov) return;
  prov.areas.forEach(function(a) {
    const opt = document.createElement("option");
    opt.value = a.code;
    // Tampilkan kode + nama agar user bisa lihat kode wilayah
    opt.textContent = "[" + a.code + "] " + a.name;
    areaSel.appendChild(opt);
  });
  areaSel.style.display = "";
}

// ── Pilih kecamatan dari dropdown ──────────────────────────────
function onAreaChange(val) {
  const loadBtn = document.getElementById("load-btn");
  const badge   = document.getElementById("area-code-badge");
  if (val) {
    const areaSel = document.getElementById("area-sel");
    const name = areaSel.options[areaSel.selectedIndex].textContent;
    selectArea(val, name);
    // Tampilkan kode area sebagai badge
    badge.textContent = "📍 " + val;
    badge.style.display = "";
    loadWeather();  // auto-load saat pilih dari dropdown
  } else {
    loadBtn.style.display = "none";
    badge.style.display = "none";
    currentAreaCode = null;
  }
}

// ── Set area terpilih ───────────────────────────────────────────
function selectArea(code, name) {
  currentAreaCode = code;
  currentAreaName = name;
  document.getElementById("load-btn").style.display = "";
  setStatus("Wilayah: " + name, "#FAC775");
}

// ── Ambil suhu real-time dari Open-Meteo (akurat, tanpa API key) ─
async function fetchRealtimeTemp(lat, lon) {
  try {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat +
      "&longitude=" + lon +
      "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,apparent_temperature" +
      "&timezone=Asia%2FJakarta";
    const res  = await fetch(url);
    if (!res.ok) return null;
    const d = await res.json();
    return d.current || null;
  } catch(e) { return null; }
}

// ── Decode WMO weather code ke deskripsi ───────────────────────
function wmoToDesc(code) {
  var map = {
    0:"Cerah",1:"Cerah Berawan",2:"Berawan",3:"Mendung",
    45:"Berkabut",48:"Berkabut Beku",
    51:"Gerimis Ringan",53:"Gerimis",55:"Gerimis Lebat",
    61:"Hujan Ringan",63:"Hujan",65:"Hujan Lebat",
    71:"Salju Ringan",73:"Salju",75:"Salju Lebat",
    80:"Hujan Lokal",81:"Hujan Deras Lokal",82:"Hujan Sangat Deras",
    95:"Badai Petir",96:"Badai + Hujan Es",99:"Badai + Hujan Es Lebat"
  };
  return map[code] || ("Kode " + code);
}

// ── Ambil data cuaca dari BMKG + suhu real-time Open-Meteo ──────
async function loadWeather(forceReload) {
  if (!currentAreaCode) return;
  if (!forceReload && lastLoadedCode === currentAreaCode) return;
  const loadBtn = document.getElementById("load-btn");
  loadBtn.innerHTML = '<i class="ti ti-loader-2"></i> Memuat...';
  loadBtn.disabled = true;
  setStatus("Mengambil data BMKG...", "#FAC775");

  try {
    const url = "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=" + currentAreaCode;
    const res  = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    const cuacaArr = data.data && data.data[0] && data.data[0].cuaca && data.data[0].cuaca[0];
    if (!cuacaArr || cuacaArr.length === 0) {
      throw new Error("Data cuaca kosong untuk kode wilayah " + currentAreaCode + ". Coba pilih kecamatan lain.");
    }

    // Ambil koordinat dari BMKG lalu fetch suhu real-time Open-Meteo
    var lat = data.lokasi && data.lokasi.lat;
    var lon = data.lokasi && data.lokasi.lon;
    var realtimeData = null;
    if (lat && lon) {
      setStatus("Mengambil suhu real-time...", "#FAC775");
      realtimeData = await fetchRealtimeTemp(lat, lon);
    }

    currentWeatherData = data;
    currentWeatherData._realtime = realtimeData; // simpan data real-time
    lastLoadedCode = currentAreaCode;
    renderWeatherStrip(data, realtimeData);
    setStatus("Data real-time aktif ✓", "#97C459");
    addBotMessage(buildWeatherSummaryMsg(data, realtimeData));
  } catch (e) {
    setStatus("Gagal ambil data", "#F09595");
    addBotMessage(
      "⚠️ Gagal mengambil data cuaca dari BMKG untuk <strong>" + esc(currentAreaName) + "</strong>.<br>" +
      "Error: <em>" + esc(e.message) + "</em><br><br>" +
      "<strong>Solusi yang bisa dicoba:</strong><br>" +
      "• Pilih kecamatan lain yang lebih dekat dengan pusat kota<br>" +
      "• Tidak semua kode kecamatan tersedia di BMKG<br><br>" +
      "Anda tetap bisa bertanya tentang pertanian secara umum!"
    );
  } finally {
    loadBtn.innerHTML = '<i class="ti ti-refresh"></i> Perbarui';
    loadBtn.disabled  = false;
  }
}

// ── Render strip cuaca ──────────────────────────────────────────
function renderWeatherStrip(data, realtimeData) {
  const strip    = document.getElementById("weather-strip");
  const lokasi   = data.lokasi || {};
  const cuacaList = (data.data && data.data[0] && data.data[0].cuaca && data.data[0].cuaca[0]) ? data.data[0].cuaca[0] : [];
  const current  = findCurrentWeather(cuacaList);

  // Gunakan suhu real-time Open-Meteo jika tersedia, fallback ke BMKG
  var suhu = realtimeData ? realtimeData.temperature_2m : (current.t != null ? current.t : null);
  var rh   = realtimeData ? realtimeData.relative_humidity_2m : (current.hu != null ? current.hu : null);
  var ws   = realtimeData ? realtimeData.wind_speed_10m : (current.ws != null ? current.ws : null);
  var desc = realtimeData ? wmoToDesc(realtimeData.weather_code) : (current.weather_desc || "--");

  strip.innerHTML = "";
  strip.classList.add("show");

  const locSpan = document.createElement("span");
  locSpan.className = "location-name";
  locSpan.innerHTML = '<i class="ti ti-map-pin"></i> ' + esc(lokasi.desa || "") + ", " + esc(lokasi.kotkab || "");
  strip.appendChild(locSpan);

  // Badge "Real-time" jika data Open-Meteo berhasil
  if (realtimeData) {
    const rtBadge = document.createElement("span");
    rtBadge.className = "w-badge realtime-badge";
    rtBadge.innerHTML = '<i class="ti ti-live-view"></i> Real-time';
    strip.appendChild(rtBadge);
  }

  var items = [
    { icon: "ti-temperature", label: suhu != null ? suhu + "°C" : "--" },
    { icon: "ti-droplet",     label: rh   != null ? rh   + "% RH" : "--" },
    { icon: "ti-wind",        label: ws   != null ? ws   + " km/j" : "--" },
    { icon: "ti-cloud",       label: desc },
  ];
  items.forEach(function(it) {
    const b = document.createElement("span");
    b.className = "w-badge";
    b.innerHTML = '<i class="ti ' + it.icon + '"></i> ' + esc(String(it.label));
    strip.appendChild(b);
  });
}

// ── Cari data cuaca paling dekat dengan waktu sekarang ──────────
function findCurrentWeather(cuacaList) {
  if (!cuacaList || cuacaList.length === 0) return {};
  var now = new Date();
  var best = cuacaList[0];
  var bestDiff = Infinity;
  cuacaList.forEach(function(w) {
    if (!w.datetime && !w.local_datetime) return;
    var dtStr = w.local_datetime || w.datetime;
    var dt = new Date(dtStr.replace(" ", "T"));
    var diff = Math.abs(dt - now);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = w;
    }
  });
  return best;
}

// ── Buat pesan ringkasan cuaca ──────────────────────────────────
function buildWeatherSummaryMsg(data, realtimeData) {
  const lokasi  = data.lokasi || {};
  const hari1   = (data.data && data.data[0] && data.data[0].cuaca && data.data[0].cuaca[0]) ? data.data[0].cuaca[0] : [];
  const current = findCurrentWeather(hari1);

  // Gunakan suhu real-time Open-Meteo jika tersedia
  var suhu = realtimeData ? realtimeData.temperature_2m : (current.t != null ? current.t : null);
  var rh   = realtimeData ? realtimeData.relative_humidity_2m : (current.hu != null ? current.hu : null);
  var ws   = realtimeData ? realtimeData.wind_speed_10m : (current.ws != null ? current.ws : null);
  var desc = realtimeData ? wmoToDesc(realtimeData.weather_code) : (current.weather_desc || "--");
  var appar = realtimeData && realtimeData.apparent_temperature != null ? realtimeData.apparent_temperature : null;

  var html = "✅ Data cuaca berhasil dimuat untuk <strong>" +
    esc(lokasi.desa || "") + ", " + esc(lokasi.kecamatan || "") + ", " +
    esc(lokasi.kotkab || "") + "</strong>.<br>";

  // Tampilkan kode area
  html += '<small style="color:#999">📋 Kode BMKG: <code>' + esc(currentAreaCode) + '</code></small><br><br>';

  if (realtimeData) {
    html += "<strong>🌡️ Suhu Real-Time (Open-Meteo):</strong><br>";
  } else {
    html += "<strong>🌡️ Kondisi Prakiraan (BMKG):</strong><br>";
  }
  html += '<span class="tag">🌡️ ' + (suhu != null ? suhu : "--") + "°C</span>";
  if (appar != null) html += '<span class="tag">🤔 Terasa ' + appar + "°C</span>";
  html += '<span class="tag">💧 ' + (rh != null ? rh : "--") + "% kelembapan</span>";
  html += '<span class="tag">💨 ' + (ws != null ? ws : "--") + " km/j</span>";
  html += '<span class="tag">' + esc(desc) + "</span><br><br>";

  if (hari1.length) {
    var minT = Infinity, maxT = -Infinity, sumHu = 0;
    hari1.forEach(function(w) {
      if ((w.t || 0) < minT) minT = w.t || 0;
      if ((w.t || 0) > maxT) maxT = w.t || 0;
      sumHu += (w.hu || 0);
    });
    var avgHu   = Math.round(sumHu / hari1.length);
    var hasRain = hari1.some(function(w) { return (w.weather || 0) >= 60; });
    html += "<strong>📊 Prakiraan BMKG hari ini:</strong> Suhu " + minT + "–" + maxT + "°C, kelembapan rata-rata " + avgHu + "%, ";
    html += hasRain
      ? '<span class="tag warn">⚠️ ada potensi hujan</span>.'
      : '<span class="tag">☀️ cerah / berawan</span>.';
    html += "<br><br>";
  }

  html += "Mau saya analisis <strong>rekomendasi tanaman</strong> yang cocok untuk kondisi ini? Atau tanyakan sesuatu yang lebih spesifik!";
  return html;
}

// ── Status indicator ────────────────────────────────────────────
function setStatus(txt, color) {
  document.getElementById("status-dot").style.background = color;
  document.getElementById("status-txt").textContent       = txt;
}

// ── Tambah pesan user ───────────────────────────────────────────
function addUserMessage(text) {
  const messages = document.getElementById("messages");
  const div = document.createElement("div");
  div.className = "msg user";
  div.innerHTML = '<div class="avatar user">Saya</div>' +
                  '<div class="bubble user">' + esc(text) + "</div>";
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
}

// ── Tambah pesan bot ────────────────────────────────────────────
function addBotMessage(html) {
  const messages = document.getElementById("messages");
  const div = document.createElement("div");
  div.className = "msg";
  div.innerHTML = '<div class="avatar bot"><i class="ti ti-plant-2"></i></div>' +
                  '<div class="bubble bot">' + html + "</div>";
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
  return div;
}

// ── Animasi loading ─────────────────────────────────────────────
function addLoadingMsg() {
  const messages = document.getElementById("messages");
  const div = document.createElement("div");
  div.className = "msg";
  div.innerHTML =
    '<div class="avatar bot"><i class="ti ti-plant-2"></i></div>' +
    '<div class="bubble bot loading">' +
      '<div class="dot"></div><div class="dot"></div><div class="dot"></div>' +
      '<span style="font-size:11px;margin-left:4px">Menganalisis...</span>' +
    "</div>";
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
  return div;
}

// ── Quick ask ───────────────────────────────────────────────────
function quickAsk(text) {
  document.getElementById("user-input").value = text;
  sendMessage();
}

// ── Handle Enter ─────────────────────────────────────────────────
function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

// ── Bangun konteks cuaca untuk prompt ───────────────────────────
function buildWeatherContext() {
  if (!currentWeatherData) {
    return "Belum ada data cuaca yang dimuat. User belum memilih lokasi dari API BMKG.";
  }
  const lokasi   = currentWeatherData.lokasi || {};
  const hari1    = (currentWeatherData.data && currentWeatherData.data[0] && currentWeatherData.data[0].cuaca && currentWeatherData.data[0].cuaca[0])
                    ? currentWeatherData.data[0].cuaca[0] : [];
  const current  = findCurrentWeather(hari1);
  const rt       = currentWeatherData._realtime || null;

  // Prioritaskan suhu real-time Open-Meteo
  var suhu = rt ? rt.temperature_2m : (current.t != null ? current.t : null);
  var rh   = rt ? rt.relative_humidity_2m : (current.hu != null ? current.hu : null);
  var ws   = rt ? rt.wind_speed_10m : (current.ws != null ? current.ws : null);
  var desc = rt ? wmoToDesc(rt.weather_code) : (current.weather_desc || current.weather_desc_en || "--");

  var minT = Infinity, maxT = -Infinity, sumHu = 0, maxRain = 0, maxWind = 0;
  if (hari1.length) {
    hari1.forEach(function(w) {
      if ((w.t  || 0) < minT) minT = w.t  || 0;
      if ((w.t  || 0) > maxT) maxT = w.t  || 0;
      sumHu    += (w.hu || 0);
      if ((w.tp || 0) > maxRain)  maxRain  = w.tp  || 0;
      if ((w.ws || 0) > maxWind)  maxWind  = w.ws  || 0;
    });
  }
  var avgHu   = hari1.length ? Math.round(sumHu / hari1.length) : 0;
  var hasRain = hari1.some(function(w) { return (w.weather || 0) >= 60; });

  return [
    "Lokasi: "    + (lokasi.desa || "") + ", " + (lokasi.kecamatan || "") + ", " + (lokasi.kotkab || "") + ", " + (lokasi.provinsi || ""),
    "Kode BMKG: " + (currentAreaCode || "-"),
    "Koordinat: lat " + (lokasi.lat || "-") + ", lon " + (lokasi.lon || "-"),
    "Suhu saat ini (real-time" + (rt ? " Open-Meteo" : " BMKG") + "): " + (suhu != null ? suhu : "--") + "°C",
    (rt && rt.apparent_temperature != null ? "Suhu terasa: " + rt.apparent_temperature + "°C" : ""),
    "Kisaran suhu hari ini (BMKG): " + (minT !== Infinity ? minT : "--") + "–" + (maxT !== -Infinity ? maxT : "--") + "°C",
    "Kelembapan saat ini: "    + (rh != null ? rh : "--") + "%",
    "Kelembapan rata-rata hari ini: " + avgHu + "%",
    "Kondisi cuaca: " + desc,
    "Kecepatan angin saat ini: " + (ws != null ? ws : "--") + " km/jam",
    "Curah hujan maks hari ini: " + maxRain + " mm",
    "Potensi hujan hari ini: " + (hasRain ? "Ya" : "Tidak"),
    "Kecepatan angin maks: " + maxWind + " km/jam",
    "Jarak pandang: " + (current.vs_text || "> 10 km"),
    "Timezone: " + (lokasi.timezone || "Asia/Jakarta"),
  ].filter(Boolean).join("\n");
}

// ── Database jawaban manual TaniCuaca (LENGKAP) ─────────────────
var MANUAL_RESPONSES = [

  // ══════════════════════════════════════════════════
  //  TANAMAN PANGAN
  // ══════════════════════════════════════════════════
  {
    keys: ["padi", "sawah", "beras", "gabah"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 75;
      return "<strong>🌾 Panduan Lengkap Budidaya Padi</strong><br><br>" +
        (t ? "📍 Suhu lokasi Anda <strong>" + t + "°C</strong> — " + (t>=22&&t<=32?"✅ ideal untuk padi!":"⚠️ di luar kisaran ideal 22–32°C.") + "<br><br>" : "") +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 22–30°C | Kelembapan: 70–80%<br>" +
        "• Curah hujan: 150–300 mm/bulan<br>" +
        "• Lahan sawah tergenang atau tadah hujan<br>" +
        "• pH tanah: 5,5–7,0<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h ? "• 🌧️ <em>Cuaca hujan saat ini</em> → risiko blast dan busuk batang meningkat!<br>" : "") +
        "• Serangan wereng coklat & penggerek batang<br>" +
        "• Kekeringan saat fase bunting → puso<br>" +
        "• Banjir saat fase vegetatif → tanaman mati<br>" +
        "• Hama tikus sawah menjelang panen<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan varietas tahan: Ciherang, Inpari 32, Mekongga<br>" +
        "• Tanam serempak se-hamparan untuk memutus siklus hama<br>" +
        "• Buat saluran drainase agar tidak tergenang berlebih<br>" +
        "• Semprot fungisida Tricyclazole jika daun berbercak<br>" +
        "• Pasang perangkap tikus di pematang sawah<br>" +
        "• Panen saat 95% gabah menguning (sekitar 110–120 HST)";
    }
  },
  {
    keys: ["panen padi", "kapan panen padi", "tanda padi siap panen", "padi siap panen", "umur panen padi", "padi berapa hari", "panen sawah", "gabah siap panen", "padi menguning", "padi rebah", "panen padi hujan", "panen padi musim hujan", "cara panen padi", "panen padi yang benar"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      var desc = c ? c.desc : "";
      return "<strong>🌾 Panduan Panen Padi</strong><br><br>" +
        "<strong>✅ Tanda-tanda padi siap panen:</strong><br>" +
        "• 90–95% butir gabah menguning keemasan<br>" +
        "• Malai padi menunduk (bobot gabah maksimal)<br>" +
        "• Kadar air gabah sekitar 22–26%<br>" +
        "• Umur tanam: 110–130 HST (varietas unggul)<br><br>" +
        (hujan ? "<strong>⚠️ PERINGATAN CUACA!</strong> Prakiraan hujan saat panen:<br>" +
        "• Jangan panen saat hujan → gabah lembap, mudah berjamur<br>" +
        "• Jika hujan terus: panen lebih awal (85–90% kuning)<br>" +
        "• Segera keringkan dengan blower/oven jika terpaksa panen<br><br>" : "") +
        "<strong>🛠️ Teknik panen yang benar:</strong><br>" +
        "• Gunakan sabit tajam, potong batang 15–20 cm di bawah malai<br>" +
        "• Panen pagi hari (07.00–10.00) untuk kadar air stabil<br>" +
        "• Jangan tunda panen > 7 hari setelah matang → gabah rontok<br>" +
        "• Ikat dalam bendel kecil, jangan ditumpuk terlalu lama<br><br>" +
        "<strong>📦 Pasca panen padi:</strong><br>" +
        "• Jemur gabah di terpal hingga kadar air <14% (1–3 hari terik)<br>" +
        "• Gabah keras jika digigit, tidak hancur → siap giling<br>" +
        "• Simpan dalam karung goni di tempat kering & tinggi";
    }
  },
  {
    keys: ["jagung"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false;
      return "<strong>🌽 Panduan Lengkap Budidaya Jagung</strong><br><br>" +
        (t ? "📍 Suhu " + t + "°C — " + (t>=21&&t<=34?"✅ cocok untuk jagung!":"⚠️ pantau pertumbuhan.") + "<br><br>" : "") +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 21–34°C | Curah hujan: 100–200 mm/bulan<br>" +
        "• Tanah gembur, drainase baik, pH 5,6–7,5<br>" +
        "• Ketinggian: 0–1.300 mdpl<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Ulat grayak (Spodoptera) — merusak daun & tongkol<br>" +
        "• Bulai (penyakit jamur) saat cuaca lembap — daun putih<br>" +
        (h ? "• 🌧️ <em>Hujan berlebih</em> → biji jagung bisa membusuk sebelum panen!<br>" : "") +
        "• Kekeringan saat fase pembungaan → gagal panen<br>" +
        "• Hama penggerek batang melemahkan tanaman<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Varietas unggul: Bisi-18, Pioneer P27, NK22<br>" +
        "• Jarak tanam 75×25 cm, satu biji per lubang<br>" +
        "• Pupuk: NPK saat tanam + Urea 30 & 45 HST<br>" +
        "• Semprot Dithane M-45 jika ada gejala bulai<br>" +
        "• Panen saat rambut tongkol cokelat kering (85–100 HST)<br>" +
        "• Jemur 2–3 hari sebelum disimpan, kadar air <14%";
    }
  },
  {
    keys: ["panen jagung", "kapan panen jagung", "tanda jagung siap panen", "jagung siap panen", "umur panen jagung", "jagung berapa hari", "tongkol jagung", "rambut jagung cokelat", "jagung kering", "panen jagung hujan"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      return "<strong>🌽 Panduan Panen Jagung</strong><br><br>" +
        "<strong>✅ Tanda-tanda jagung siap panen:</strong><br>" +
        "• Rambut tongkol (silky) berwarna cokelat tua & kering<br>" +
        "• Kelobot (kulit) menguning dan mudah dibuka<br>" +
        "• Biji keras, bila ditekan tidak mengeluarkan air susu<br>" +
        "• Umur tanam: 85–110 HST (varietas)<br><br>" +
        (hujan ? "<strong>⚠️ PERINGATAN CUACA!</strong> Hujan diprediksi:<br>" +
        "• Panen segera jika rambut sudah cokelat 80% → cegah busuk tongkol<br>" +
        "• Jangan biarkan jagung terlalu lama di lahan saat hujan<br>" +
        "• Segera kupas kelobot & jemur di tempat teduh berangin<br><br>" : "") +
        "<strong>🛠️ Cara panen & pascapanen:</strong><br>" +
        "• Petik tongkol, kupas kelobot di lahan untuk kurangi berat<br>" +
        "• Jemur 3–5 hari hingga kadar air <14% (biji tidak beku)<br>" +
        "• Simpan dalam karung berongga, letakkan di atas ganjal kayu<br>" +
        "• Biji jagung siap giling jika gigitan tidak meninggalkan bekas";
    }
  },
  {
    keys: ["panen cabai", "kapan panen cabai", "cabe siap panen", "tanda cabai siap panen", "panen cabe merah", "cabai petik", "umur panen cabai", "cabe berapa hari", "panen cabai hujan", "cabai busuk panen"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      var lm = c ? c.kelembapan : 75;
      return "<strong>🌶️ Panduan Panen Cabai</strong><br><br>" +
        "<strong>✅ Tanda-tanda cabai siap panen:</strong><br>" +
        "• Warna merah merata ±95% (untuk cabai merah)<br>" +
        "• Buah terasa keras saat dipencet<br>" +
        "• Tangkai buah mudah lepas dengan sedikit sentuhan<br>" +
        "• Umur panen pertama: 65–80 HST<br><br>" +
        ((hujan || lm > 80) ? "<strong>⚠️ PERINGATAN!</strong> Kelembapan tinggi / hujan:<br>" +
        "• Risiko antraknosa (buah bercak hitam) sangat tinggi!<br>" +
        "• Panen lebih cepat dari jadwal (70% merah sudah bisa)<br>" +
        "• Segera sortir buah yang cacat/busuk pisahkan<br>" +
        "• Jangan tumpuk cabai basah → cepat membusuk<br><br>" : "") +
        "<strong>🛠️ Teknik panen & pascapanen:</strong><br>" +
        "• Petik dengan gagang buah (±0,5 cm) agar tidak luka<br>" +
        "• Gunakan gunting/petik tangan, jangan ditarik kasar<br>" +
        "• Panen tiap 3–5 hari karena cabai tidak serempak masak<br>" +
        "• Sortir berdasarkan ukuran & tingkat kematangan<br>" +
        "• Simpan di keranjang berventilasi, hindari plastik tertutup<br>" +
        "• Untuk awet: simpan di kulkas 10–12°C (bisa tahan 2 minggu)";
    }
  },
  {
    keys: ["simpan gabah", "cara simpan gabah", "gabah awet", "gudang gabah", "karung gabah", "gabah berjamur", "gabah busuk", "keringkan gabah", "jemur gabah", "kadar air gabah"],
    jawab: function(c) {
      return "<strong>📦 Panduan Menyimpan Gabah & Beras</strong><br><br>" +
        "<strong>✅ Syarat gabah siap simpan:</strong><br>" +
        "• Kadar air maksimal 14% (cara tes: gigit → bunyi \"kriet\"<br>" +
        "• Tidak ada kotoran/kerikil/jerami tersisa<br>" +
        "• Suhu gabah saat masuk gudang = suhu ruang (tidak panas)<br><br>" +
        "<strong>🛠️ Cara simpan yang benar:</strong><br>" +
        "• Gunakan karung goni/kain (bukan plastik kedap udara)<br>" +
        "• Letakkan di atas pallet kayu/bambu, jangan langsung di tanah<br>" +
        "• Jaga jarak antar karung (±10 cm) untuk sirkulasi udara<br>" +
        "• Campur daun sirsak/daun salam (pengusir serangga alami)<br>" +
        "• Tutup bagian atas dengan terpal jika gudang bocor<br><br>" +
        "<strong>⚠️ Tanda gabah bermasalah:</strong><br>" +
        "• Bercak hitam/hijau → jamur, jangan dicampur!<br>" +
        "• Bau apek/busuk → kadar air terlalu tinggi<br>" +
        "• Ada serbuk tepung → kutu bubuk menyerang<br><br>" +
        "<strong>💡 Tips tambahan:</strong> Cek gabah tiap 2 minggu, aduk/aduk agar tidak menggumpal.";
    }
  },
  {
    keys: ["simpan jagung", "cara simpan jagung", "jagung awet", "jagung berjamur", "jagung gudang", "keringkan jagung", "jemur jagung", "kadar air jagung", "aflatoksin jagung"],
    jawab: function(c) {
      return "<strong>📦 Panduan Menyimpan Jagung</strong><br><br>" +
        "<strong>✅ Syarat jagung siap simpan:</strong><br>" +
        "• Kadar air <14% (biji keras, tidak berkerut)<br>" +
        "• Tidak ada biji pecah/tumbuk (rentan jamur)<br>" +
        "• Sudah dipisahkan dari kelobot & rambut jagung<br><br>" +
        "<strong>🛠️ Cara simpan yang benar:</strong><br>" +
        "• Gunakan karung anyam plastik (berpori) agar udara sirkulasi<br>" +
        "• Letakkan di rak bambu, jauh dari dinding lembap<br>" +
        "• Taburi kapur sirih/zeolit di dasar karung untuk serap uap air<br>" +
        "• Jangan simpan campur dengan gabung (hama berbeda)<br>" +
        "• Ideal dalam ruang bersuhu 25–28°C dengan kelembapan 65–70%<br><br>" +
        "<strong>⚠️ ALERT! Aflatoksin sangat berbahaya:</strong><br>" +
        "• Jamur Aspergillus menghasilkan racun aflatoksin (karsinogen)<br>" +
        "• Jagung berjamur hijau/kuning → JANGAN DIBERIKAN KE TERNAK!<br>" +
        "• Ciri: biji berubah warna, berlapis serbuk, bau apek<br>" +
        "• Jika terinfeksi, hanya aman untuk industri etanol<br><br>" +
        "<strong>💡 Umur simpan:</strong> Jagung kering bisa tahan 6–12 bulan jika disimpan ideal.";
    }
  },
  {
    keys: ["simpan cabai", "cara simpan cabai", "cabai awet", "cabai busuk", "cabai segar", "awetkan cabai", "simpan cabe", "cabai kering", "cabai bubuk"],
    jawab: function(c) {
      var lm = c ? c.kelembapan : 75;
      return "<strong>🌶️ Panduan Menyimpan Cabai</strong><br><br>" +
        ((lm > 80) ? "<strong>⚠️ Cuaca lembap!</strong> Cabai sangat mudah busuk di kelembapan tinggi.<br><br>" : "") +
        "<strong>❄️ Cara simpan segar (kulkas):</strong><br>" +
        "• Buang tangkai, sortir yang cacat/busuk<br>" +
        "• Bungkus tisu dapur + masukkan plastik berlubang<br>" +
        "• Letakkan di chiller (suhu 8–12°C) → tahan 1–2 minggu<br>" +
        "• Jangan dicuci dulu! Cuci saat akan dimasak saja<br><br>" +
        "<strong>🌞 Cara simpan kering (tahan lama):</strong><br>" +
        "• Jemur cabai merah utuh 2–3 hari di terik matahari<br>" +
        "• Potong kecil-kecil untuk cabai kering instan<br>" +
        "• Simpan dalam toples kedap udara + silica gel<br>" +
        "• Cabai kering bisa tahan 6–12 bulan<br><br>" +
        "<strong>⚡ Alternatif cepat:</strong><br>" +
        "• Blender cabai + sedikit minyak → simpan freezer 3 bulan<br>" +
        "• Potong kecil, vacuum seal → freezer 6 bulan";
    }
  },
  {
    keys: ["harga gabah", "harga padi", "harga jagung", "harga cabai", "harga cabe", "harga bawang", "harga panen", "jual gabah", "jual padi", "jual hasil panen", "pasarkan gabah", "tempat jual gabah"],
    jawab: function(c) {
      return "<strong>💰 Informasi Harga & Pemasaran Hasil Panen</strong><br><br>" +
        "<strong>📊 Harga referensi (saat ini di tingkat petani):</strong><br>" +
        "• Gabah kering panen (GKP): Rp 5.000–6.500/kg<br>" +
        "• Gabah kering giling (GKG): Rp 6.500–8.500/kg<br>" +
        "• Jagung pipil kering: Rp 4.000–5.500/kg<br>" +
        "• Cabai merah keriting: Rp 30.000–60.000/kg (fluktuatif tinggi)<br>" +
        "• Bawang merah: Rp 25.000–40.000/kg<br><br>" +
        "<strong>🛠️ Tips menjual hasil panen agar untung maksimal:</strong><br>" +
        "• Jangan panen saat harga anjlok (biasanya panen raya)<br>" +
        "• Simpan gabah/jagung 1–2 bulan → harga biasanya naik<br>" +
        "• Bergabung dengan kelompok tani untuk tawar menawar kolektif<br>" +
        "• Jual ke Bulog jika harga pasar di bawah HPP (Harga Pembelian Pemerintah)<br>" +
        "• Keringkan hingga standar SNI untuk dapat harga premium<br><br>" +
        "<strong>📱 Aplikasi cek harga:</strong><br>" +
        "• Info Pangan Jakarta (real-time pasar induk)<br>" +
        "• Pusat Informasi Harga Pangan Strategis (PIHPS)<br>" +
        "• Aplikasi Mobile JKN untuk info harga cabai & bawang<br><br>" +
        "💡 <em>Harga dapat berubah sewaktu-waktu tergantung wilayah & musim.</em>";
    }
  },
  {
    keys: ["panen hujan", "panen musim hujan", "panen saat hujan", "hujan panen", "hujan mau panen", "gagal panen hujan", "panen banjir", "panen tergenang"],
    jawab: function(c) {
      return "<strong>⚠️ DARURAT! Panduan Panen Saat Cuaca Hujan/Banjir</strong><br><br>" +
        "<strong>✅ Jika hujan ringan dan panen tidak bisa ditunda:</strong><br>" +
        "• Paksa panen hanya jika tanaman sudah >90% matang<br>" +
        "• Gunakan penutup kepala & alas terpal saat mengangkut hasil<br>" +
        "• Segera keringkan dengan blower/oven pengering (jika ada)<br>" +
        "• Jangan tumpuk hasil panen dalam karung tertutup → cepat panas & busuk<br><br>" +
        "<strong>❌ JANGAN panen jika:</strong><br>" +
        "• Hujan lebat disertai angin kencang → risiko keselamatan<br>" +
        "• Lahan tergenang air >10 cm → panen akan lumpur & kotor<br>" +
        "• Tanaman masih <70% matang → hasil jelek & tidak ekonomis<br><br>" +
        "<strong>🛠️ Tindakan jika panen TERPAKSA saat hujan:</strong><br>" +
        "1. Potong langsung di sawah/ladang, jangan bawa ke tempat kering<br>" +
        "2. Tiriskan air dari hasil panen dengan ayakan bambu<br>" +
        "3. Jemur dengan kipas angin / blower sebelum dijemur matahari<br>" +
        "4. Pantau kelembapan hasil panen → jika >20%, harus dikeringkan intensif<br>" +
        "5. Campur abu dapur tipis-tipis untuk serap kelembapan ekstra<br><br>" +
        "<strong>💡 Saran jangka panjang:</strong> Buat greenhouse sederhana atau atap panen portabel untuk musim hujan tahun depan!";
    }
  },
  {
    keys: ["pascapanen bawang", "simpan bawang merah", "bawang merah awet", "bawang busuk", "panen bawang merah", "curing bawang", "bawang merah simpan"],
    jawab: function(c) {
      return "<strong>🧅 Panduan Panen & Pascapanen Bawang Merah</strong><br><br>" +
        "<strong>✅ Tanda panen bawang merah:</strong><br>" +
        "• Daun 60–70% rebah/menguning (umur 60–75 HST)<br>" +
        "• Leher umbi mengecil & mengeras<br>" +
        "• Kulit umbi mengkilap dan kering<br><br>" +
        "<strong>🛠️ Proses curing (pengeringan) sangat penting!</strong><br>" +
        "• Setelah panen, jemur di bawah sinar matahari 2–3 hari<br>" +
        "• Balik tiap 4 jam agar merata<br>" +
        "• Pindahkan ke tempat teduh & angin, jemur 5–7 hari lagi<br>" +
        "• Potong daun, sisakan 2–3 cm dari umbi<br>" +
        "• Sortir umbi kecil/rusak untuk dijual lebih cepat<br><br>" +
        "<strong>📦 Cara simpan bawang merah tahan 2–3 bulan:</strong><br>" +
        "• Simpan dalam anyaman bambu/keranjang berlubang<br>" +
        "• Jangan gunakan plastik tertutup! Bawang akan busuk<br>" +
        "• Letakkan di ruang kering & bersirkulasi (suhu 25–30°C)<br>" +
        "• Jangan simpan bersama kentang/wortel (mempercepat tumbuh tunas)<br>" +
        "• Taburi kapur/zeolit jika kelembapan ruang tinggi<br><br>" +
        "<strong>⚠️ Ciri bawang busuk:</strong> lunak, berair, bau tidak sedap, ada lalat kecil → segera pisahkan!";
    }
  },
   {
    keys: [
      // dampak cuaca
      "dampak cuaca", "dampak hujan", "dampak kemarau", "dampak angin", "dampak suhu",
      "pengaruh cuaca", "pengaruh hujan", "pengaruh kemarau", "pengaruh suhu", "pengaruh angin",
      "akibat cuaca", "akibat hujan", "akibat kemarau", "akibat suhu panas", "akibat angin kencang",
      // risiko
      "risiko cuaca", "risiko pertanian", "risiko tanam", "risiko gagal panen", "risiko petani",
      "bahaya cuaca", "bahaya hujan lebat", "bahaya kemarau panjang", "bahaya angin topan",
      "ancaman cuaca", "ancaman pertanian", "ancaman gagal panen",
      // perubahan iklim
      "perubahan iklim", "climate change", "pemanasan global", "global warming", "iklim berubah",
      "cuaca tidak menentu", "cuaca ekstrem", "anomali cuaca", "cuaca tidak normal",
      // mitigasi & adaptasi
      "cara mengatasi cuaca", "cara menghadapi hujan", "cara menghadapi kemarau",
      "strategi cuaca", "adaptasi cuaca", "mitigasi bencana", "antisipasi cuaca",
      "solusi cuaca ekstrem", "cara bertahan kemarau", "cara bertahan banjir",
      // kondisi darurat
      "banjir", "kekeringan", "longsor", "El Nino", "La Nina", "elnino", "lanina",
      "musim pancaroba", "pancaroba", "transisi musim", "pergantian musim",
      // pertanyaan mendalam
      "jelaskan dampak", "apa dampak", "bagaimana dampak", "seberapa parah",
      "apa risiko", "bagaimana risiko", "apa bahaya", "bagaimana pengaruh",
      "kenapa gagal panen", "penyebab gagal panen", "mengapa tanaman mati",
      "kenapa tanaman layu", "kenapa padi rusak", "kenapa tanaman busuk"
    ],
    jawab: function(c) {
      var suhu = c ? c.suhu : null;
      var hujan = c ? c.hujan : false;
      var angin = c ? c.angin : 0;
      var lm = c ? c.kelembapan : null;
 
      var kondisi = c ? (
        "📍 <strong>Kondisi Cuaca Saat Ini di Lokasi Anda:</strong><br>" +
        "• Suhu: <strong>" + suhu + "°C</strong>" + (suhu > 33 ? " — ⚠️ Sangat panas, risiko tinggi!" : suhu < 20 ? " — ❄️ Sejuk, waspadai tanaman tropis" : " — Normal") + "<br>" +
        "• Kelembapan: <strong>" + lm + "%</strong>" + (lm > 85 ? " — ⚠️ Sangat lembap, jamur mengancam!" : "") + "<br>" +
        "• Angin: <strong>" + angin + " km/jam</strong>" + (angin > 30 ? " — ⚠️ Kencang, amankan tanaman!" : "") + "<br>" +
        (hujan ? "• ☔ Hujan diprakirakan — waspadai genangan & erosi<br>" : "") +
        "<br>"
      ) : "";
 
      return "⚠️ <strong>Analisis Mendalam: Dampak & Risiko Cuaca terhadap Pertanian</strong><br><br>" +
        kondisi +
        "<strong>🌧️ Dampak Hujan Lebat / Banjir:</strong><br>" +
        "• Akar tanaman membusuk akibat genangan air > 24 jam<br>" +
        "• Erosi tanah → kehilangan lapisan humus subur<br>" +
        "• Ledakan penyakit jamur: antraknosa, blast padi, downy mildew<br>" +
        "• Hama siput & bekicot berkembang pesat<br>" +
        "• Nutrisi tanah larut terbawa air hujan<br>" +
        "• Bunga & serbuk sari rusak → gagal pembuahan<br><br>" +
        "<strong>☀️ Dampak Kemarau Panjang / Kekeringan:</strong><br>" +
        "• Tanaman layu, pertumbuhan terhenti, daun menggulung<br>" +
        "• Gagal panen total jika kekeringan > 2 minggu tanpa irigasi<br>" +
        "• Hama meningkat: belalang, kutu daun, tungau<br>" +
        "• Tanah retak → akar putus, struktur tanah rusak<br>" +
        "• El Niño memperparah kemarau hingga 3–6 bulan<br><br>" +
        "<strong>💨 Dampak Angin Kencang / Badai:</strong><br>" +
        "• Tanaman jagung, pisang, papaya roboh (lodging)<br>" +
        "• Buah rontok sebelum matang<br>" +
        "• Penyebaran penyakit virus & spora jamur makin cepat<br>" +
        "• Kerusakan fasilitas: greenhouse, ajir, jaring paranet<br><br>" +
        "<strong>🌡️ Dampak Suhu Ekstrem:</strong><br>" +
        "• Suhu > 35°C → bunga rontok pada cabai, tomat, buncis<br>" +
        "• Suhu < 15°C → tanaman tropis stres, pertumbuhan terhenti<br>" +
        "• Pancaroba (transisi musim) → serangan hama & penyakit mendadak<br><br>" +
        "<strong>🛡️ Strategi Mitigasi & Adaptasi:</strong><br>" +
        "• Buat sistem drainase & embung sebelum musim hujan<br>" +
        "• Pilih varietas toleran kekeringan / banjir sesuai prakiraan BMKG<br>" +
        "• Pasang mulsa tebal untuk jaga kelembapan tanah<br>" +
        "• Pantau Peringatan Dini BMKG setiap hari (klik 🔔 Peringatan)<br>" +
        "• Asuransikan lahan melalui program AUTP/AUTK Kementan<br><br>" +
        "💬 <em>Tanyakan lebih spesifik: \"Dampak El Niño untuk tanaman padi?\", \"Cara atasi banjir di lahan sayuran?\", dll.</em>";
    }
  },
  {
    keys: ["kedelai", "kacang kedelai"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🫘 Panduan Budidaya Kedelai</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 25–27°C | Curah hujan: 100–200 mm/bulan<br>" +
        "• pH tanah: 5,8–7,0 | Lahan terbuka, sinar penuh<br>" +
        "• Cocok ditanam setelah panen padi (lahan kering)<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Penggerek polong → hasil biji berkurang drastis<br>" +
        (h ? "• 🌧️ <em>Cuaca hujan</em> → penyakit karat daun & busuk akar!<br>" : "") +
        "• Kekeringan saat pengisian biji → polong hampa<br>" +
        "• Biji kecil jika tanah kekurangan kalsium & belerang<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Inokulasi benih dengan Rhizobium untuk hemat pupuk N<br>" +
        "• Beri kapur pertanian jika pH tanah < 6,0<br>" +
        "• Varietas: Anjasmoro, Grobogan, Dena 1<br>" +
        "• Panen 80–90 HST saat 95% polong menguning";
    }
  },
  {
    keys: ["kacang tanah", "kacang"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🥜 Panduan Budidaya Kacang Tanah</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 25–35°C | pH tanah: 6,0–6,5<br>" +
        "• Tanah berpasir-liat, gembur, drainase baik<br>" +
        "• Cocok untuk lahan kering & tadah hujan<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Layu bakteri & bercak daun saat musim hujan<br>" +
        "• Tanah terlalu liat → polong sulit terbentuk<br>" +
        "• Aflatoksin (jamur) jika panen saat kondisi lembap<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gemburkan tanah dalam sebelum tanam<br>" +
        "• Beri kapur dolomit untuk kebutuhan kalsium<br>" +
        "• Panen saat daun mulai menguning, kulit polong keras<br>" +
        "• Segera jemur hingga kadar air <9% untuk cegah jamur";
    }
  },
  {
    keys: ["kacang hijau"],
    jawab: function(c) {
      return "<strong>🌿 Panduan Budidaya Kacang Hijau</strong><br><br>" +
        "<strong>✅ Keunggulan kacang hijau:</strong><br>" +
        "• Siklus sangat pendek: 55–70 hari<br>" +
        "• Tahan kekeringan, ideal musim kemarau<br>" +
        "• Harga jual stabil, permintaan tinggi<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Busuk biji jika tanah terlalu becek<br>" +
        "• Hama thrips merusak bunga → gagal berpolong<br>" +
        "• Panen tidak serempak, butuh beberapa kali petik<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Tanam saat akhir musim hujan atau awal kemarau<br>" +
        "• Jarak tanam 40×15 cm, 2 biji per lubang<br>" +
        "• Varietas: Vima-1, Murai, Sriti<br>" +
        "• Panen saat polong 80% menghitam";
    }
  },
  {
    keys: ["halo", "hai", "hi", "hello", "hey", "hei", "selamat", "apa kabar", "apa khabar", "kabar", "gimana kabar", "assalamu", "assalamualaikum", "permisi", "pagi", "siang", "sore", "malam", "help", "bantuan", "bisa apa", "apa bisa", "tolong", "mulai", "start", "hei bot", "halo bot", "hai bot"],
    jawab: function(c) {
      return "👋 <strong>Halo! Saya TaniCuaca</strong> — asisten pertanian berbasis data BMKG.<br><br>" +
        "Saya bisa menjawab pertanyaan tentang:<br><br>" +
        "<strong>🌱 Tanaman Pangan:</strong> padi, jagung, kedelai, kacang tanah, singkong<br>" +
        "<strong>🥬 Sayuran:</strong> cabai, tomat, bawang, kangkung, wortel, kubis, terong<br>" +
        "<strong>🍌 Buah:</strong> pisang, pepaya, semangka, melon<br>" +
        "<strong>🌴 Perkebunan:</strong> kelapa sawit, kopi, kakao, tebu<br><br>" +
        "<strong>🌦️ Cuaca & Pertanian:</strong><br>" +
        "• Dampak hujan/kemarau/angin/panas terhadap tanaman<br>" +
        "• Rekomendasi tanaman sesuai kondisi cuaca BMKG<br>" +
        "• Jadwal & musim tanam yang tepat<br><br>" +
        "<strong>🛠️ Teknis Budidaya:</strong><br>" +
        "• Hama, penyakit, pupuk, irigasi, mulsa, rotasi<br>" +
        "• Pascapanen & strategi jual hasil pertanian<br><br>" +
        "Coba tanyakan: <em>\"Dengan suhu Klaten enaknya tanam apa?\"</em> 🌾";
    }
  },
  {
    keys: ["terima kasih", "terimakasih", "makasih", "thanks", "thank you", "thx", "tq", "tengkyu", "mantap", "keren", "bagus", "hebat", "top", "jos", "oke banget", "membantu", "sangat membantu", "berguna", "bermanfaat", "luar biasa", "sip", "oke", "ok", "good", "nice", "perfect", "sempurna"],
    jawab: function(c) {
      return "😊 <strong>Sama-sama! Senang bisa membantu Anda.</strong><br><br>" +
        "Jika ada pertanyaan lain seputar cuaca dan pertanian, jangan ragu untuk bertanya ya! 🌾<br><br>" +
        "<strong>💡 Hal lain yang bisa saya bantu:</strong><br>" +
        "• 🌱 Rekomendasi tanaman sesuai cuaca saat ini<br>" +
        "• 🌧️ Strategi menghadapi musim hujan / kemarau<br>" +
        "• 🐛 Penanganan hama & penyakit tanaman<br>" +
        "• 💊 Panduan pemupukan & irigasi<br>" +
        "• 🌾 Tips panen & pascapanen<br><br>" +
        "Semoga panen Anda melimpah! 🙏";
    }
  },
  {
    keys: ["singkong", "ketela", "ubi kayu", "ubi"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🥔 Panduan Budidaya Singkong</strong><br><br>" +
        "<strong>✅ Syarat tumbuh & keunggulan:</strong><br>" +
        "• Suhu: 25–29°C | Curah hujan: 760–1.000 mm/tahun<br>" +
        "• Sangat tahan kering, tumbuh di tanah kurang subur<br>" +
        "• Panen fleksibel: 7–12 bulan sesuai kebutuhan<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Tungau merah (Tetranychus) — daun menguning & rontok<br>" +
        "• Busuk umbi jika lahan tergenang/drainase buruk<br>" +
        "• HCN tinggi jika kekeringan berat (rasa pahit)<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Pilih stek batang tua berumur 8–12 bulan<br>" +
        "• Jarak tanam 100×100 cm, tanam miring 45°<br>" +
        "• Buat guludan untuk drainase di musim hujan<br>" +
        "• Varietas: Gajah, UJ-5, Adira 4, Malang-6<br>" +
        "• Semprot akarisida jika ada serangan tungau merah";
    }
  },

  // ══════════════════════════════════════════════════
  //  SAYURAN
  // ══════════════════════════════════════════════════
  {
    keys: ["cabai", "cabe", "lombok", "rawit"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 75;
      return "<strong>🌶️ Panduan Lengkap Budidaya Cabai</strong><br><br>" +
        (t ? "📍 Suhu " + t + "°C — " + (t>=24&&t<=28?"✅ ideal untuk cabai!":"⚠️ batas toleransi, pantau tanaman.") + "<br><br>" : "") +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 24–28°C | Kelembapan: 70–80%<br>" +
        "• pH tanah: 5,5–6,8 | Drainase baik<br>" +
        "• Butuh sinar matahari minimal 8 jam/hari<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h || lm>80 ? "• 🌧️ <em>Cuaca lembap saat ini</em> → WASPADA antraknosa (buah busuk) & phytophthora!<br>" : "") +
        "• Virus kuning (Gemini virus) ditularkan kutu kebul<br>" +
        "• Layu Fusarium — batang menghitam dari pangkal<br>" +
        "• Bunga rontok saat suhu > 32°C atau hujan deras<br>" +
        "• Patek/antraknosa — bercak hitam cekung di buah<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan mulsa plastik hitam-perak (reflektif)<br>" +
        "• Semprot fungisida Mankozeb/Propineb tiap 7 hari saat musim hujan<br>" +
        "• Pasang ajir & ikat agar tidak rebah<br>" +
        "• Varietas: Lado F1, Kencana, Hot Chilli, Gada<br>" +
        "• Panen pertama umur 60–75 HST, selanjutnya tiap 3–5 hari";
    }
  },
  {
    keys: ["tomat"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false;
      return "<strong>🍅 Panduan Lengkap Budidaya Tomat</strong><br><br>" +
        (t ? "📍 Suhu " + t + "°C — " + (t>=20&&t<=27?"✅ kondisi baik untuk tomat!":"⚠️ tomat kurang optimal, cari varietas adaptif.") + "<br><br>" : "") +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 20–27°C (malam ideal 15–20°C)<br>" +
        "• Kelembapan: 60–80% | pH tanah: 5,5–6,5<br>" +
        "• Tanah lempung berpasir, kaya humus<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h ? "• 🌧️ <em>Cuaca hujan</em> → busuk ujung buah & early blight meningkat!<br>" : "") +
        "• Busuk ujung buah (BER) — kekurangan kalsium<br>" +
        "• Early blight & late blight — bercak cokelat daun<br>" +
        "• Kutu kebul menularkan virus kuning<br>" +
        "• Buah retak jika penyiraman tidak konsisten<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Semai bibit 25–30 hari, pindah saat 4–5 daun<br>" +
        "• Pangkas tunas air (wiwil) rutin tiap minggu<br>" +
        "• Siram konsisten, jangan biarkan kering lalu basah tiba-tiba<br>" +
        "• Semprot kalsium nitrat untuk cegah BER<br>" +
        "• Varietas: Servo F1, Permata, Betavila<br>" +
        "• Panen 60–100 HST saat buah merah merata";
    }
  },
  {
    keys: ["bawang merah", "bawang"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false;
      return "<strong>🧅 Panduan Budidaya Bawang Merah</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 25–32°C | Kelembapan: 50–70%<br>" +
        "• Butuh sinar matahari 12+ jam/hari<br>" +
        "• pH tanah: 5,6–7,0 | Drainase baik<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h ? "• 🌧️ <em>Cuaca hujan saat ini</em> → risiko layu Fusarium & busuk umbi sangat tinggi!<br>" : "") +
        "• Layu Fusarium — umbi membusuk dari dalam<br>" +
        "• Bercak ungu (Alternaria) — daun bercak kuning-ungu<br>" +
        "• Ulat bawang — daun berlubang & mengering<br>" +
        "• Musim hujan sangat tidak ideal untuk bawang merah<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Tanam saat musim kemarau untuk hasil optimal<br>" +
        "• Buat bedengan tinggi 30 cm, lebar 1–1,2 m<br>" +
        "• Gunakan bibit bersertifikat bebas penyakit<br>" +
        "• Rotasi dengan tanaman non-bawang tiap musim<br>" +
        "• Varietas: Bima Brebes, Trisula, Bangkok<br>" +
        "• Panen 60–70 HST saat daun 60–70% rebah";
    }
  },
  
  {
    keys: ["bawang putih"],
    jawab: function(c) {
      return "<strong>🧄 Panduan Budidaya Bawang Putih</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 15–20°C (cocok dataran tinggi 700+ mdpl)<br>" +
        "• Tanah lempung berpasir, humus tinggi<br>" +
        "• Butuh vernalisasi (suhu dingin) untuk berumbi<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Gagal berumbi jika suhu terlalu panas<br>" +
        "• Penyakit busuk leher (Botrytis) di musim hujan<br>" +
        "• Nematoda merusak umbi di tanah yang sama terus-menerus<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Tanam di daerah pegunungan (Temanggung, Tawangmangu)<br>" +
        "• Gunakan siung besar untuk bibit berkualitas<br>" +
        "• Rotasi tanaman wajib tiap musim<br>" +
        "• Varietas: Lumbu Kuning, Tawangmangu Baru";
    }
  },
  {
    keys: ["kangkung"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🥬 Panduan Budidaya Kangkung</strong><br><br>" +
        "<strong>✅ Keunggulan kangkung:</strong><br>" +
        "• Tumbuh sangat cepat: panen 25–30 hari<br>" +
        "• Tahan panas, cocok musim kemarau<br>" +
        "• Bisa ditanam di darat maupun air<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Ulat dan belalang memakan daun<br>" +
        "• Kualitas turun jika kekurangan air<br>" +
        "• Harga jual rendah saat panen raya<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Siram 2x sehari untuk pertumbuhan optimal<br>" +
        "• Jarak tanam darat: 20×20 cm<br>" +
        "• Pupuk urea setiap 10 hari untuk daun rimbun<br>" +
        "• Panen sisa tangkai untuk tumbuh kembali";
    }
  },
  {
    keys: ["bayam"],
    jawab: function(c) {
      return "<strong>🌿 Panduan Budidaya Bayam</strong><br><br>" +
        "<strong>✅ Syarat tumbuh & keunggulan:</strong><br>" +
        "• Suhu: 25–35°C | Tumbuh baik di dataran rendah<br>" +
        "• Panen sangat cepat: 20–25 hari<br>" +
        "• Permintaan tinggi, mudah dijual<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Ulat tanah menyerang akar di malam hari<br>" +
        "• Busuk batang jika terlalu lembap<br>" +
        "• Daun cepat layu saat suhu sangat tinggi<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Sebar benih langsung di bedengan gembur<br>" +
        "• Siram pagi hari, jangan terlalu basah malam hari<br>" +
        "• Panen saat tinggi 20–25 cm<br>" +
        "• Varietas: Giti Hijau, Mira, Maestro";
    }
  },
  {
    keys: ["wortel"],
    jawab: function(c) {
      return "<strong>🥕 Panduan Budidaya Wortel</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 16–21°C (dataran tinggi 1.000+ mdpl)<br>" +
        "• Tanah gembur dalam, berpasir, bebas batu<br>" +
        "• pH tanah: 6,0–7,0<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Umbi bercabang jika tanah berbatu/keras<br>" +
        "• Nematoda merusak bentuk umbi<br>" +
        "• Busuk umbi jika drainase buruk<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Bajak tanah sedalam 40 cm sebelum tanam<br>" +
        "• Tabur benih tipis, tutup tanah tipis<br>" +
        "• Varietas: New Kuroda, Chantenay<br>" +
        "• Panen 90–120 hari saat diameter 2–3 cm";
    }
  },
  {
    keys: ["kubis", "kol", "brokoli", "kembang kol", "sawi"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🥦 Panduan Sayuran Crucifera (Kubis/Brokoli/Sawi)</strong><br><br>" +
        (t && t > 28 ? "⚠️ Suhu " + t + "°C terlalu panas untuk kubis/brokoli. Lebih cocok di dataran tinggi!<br><br>" : "") +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 15–25°C | Dataran 700–3.000 mdpl<br>" +
        "• Tanah lempung berpasir, kaya organik<br>" +
        "• pH: 6,0–7,0 | Curah hujan merata<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Ulat daun (Plutella xylostella) — hama utama!<br>" +
        "• Busuk hitam (blackrot) saat musim hujan<br>" +
        "• Kepala tidak terbentuk jika suhu terlalu panas<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Semprot Bacillus thuringiensis (Bt) untuk ulat<br>" +
        "• Rotasi dengan bukan family Crucifera tiap musim<br>" +
        "• Varietas kubis: KK Cross, Grand 11 | Brokoli: Lucky, Batavia";
    }
  },
  {
    keys: ["terong", "terung"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🍆 Panduan Budidaya Terong</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 22–30°C | Kelembapan: 65–75%<br>" +
        "• Tahan panas, cocok dataran rendah<br>" +
        "• pH tanah: 5,5–7,0<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h ? "• 🌧️ <em>Cuaca hujan</em> → layu bakteri & busuk buah meningkat!<br>" : "") +
        "• Penggerek buah — buah berlubang di dalam<br>" +
        "• Layu bakteri Ralstonia — tanaman layu mendadak<br>" +
        "• Tungau merah saat musim kemarau panjang<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan perangkap feromon untuk penggerek buah<br>" +
        "• Cabut dan bakar tanaman yang layu bakteri<br>" +
        "• Varietas: Hijau Panjang, Antaboga 1, Yuvita<br>" +
        "• Panen saat buah mengkilap, belum terlalu tua";
    }
  },
  {
    keys: ["mentimun", "timun", "cucumber"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🥒 Panduan Budidaya Mentimun</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 25–30°C | Kelembapan: 50–85%<br>" +
        "• Tumbuh cepat, panen mulai 35–40 HST<br>" +
        "• pH tanah: 6,0–7,0<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h ? "• 🌧️ <em>Cuaca lembap</em> → embun tepung (powdery mildew) pada daun!<br>" : "") +
        "• Layu Fusarium — akar membusuk<br>" +
        "• Buah pahit jika kekurangan air atau stres panas<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Pasang lanjaran/tali untuk merambat<br>" +
        "• Siram rutin, jangan sampai layu<br>" +
        "• Varietas: Venus F1, Mercy, Hercules<br>" +
        "• Panen tiap 2–3 hari agar bunga terus muncul";
    }
  },
  {
    keys: ["kentang"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🥔 Panduan Budidaya Kentang</strong><br><br>" +
        (t && t > 25 ? "⚠️ Suhu " + t + "°C terlalu panas untuk kentang! Ideal di dataran tinggi > 1.000 mdpl.<br><br>" : "") +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 15–20°C (dataran tinggi 1.000–3.000 mdpl)<br>" +
        "• Tanah gembur, drainase sangat baik<br>" +
        "• pH tanah: 5,0–6,5<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Late blight (Phytophthora) — penyakit paling merusak<br>" +
        "• Umbi busuk jika tanah tergenang<br>" +
        "• Virus Y kentang dari kutu daun<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan bibit bersertifikat (G2/G3)<br>" +
        "• Semprot fungisida Mankozeb preventif tiap 7 hari<br>" +
        "• Varietas: Granola, Atlantic, Dayang Sumbi<br>" +
        "• Panen 90–120 HST saat kulit umbi tidak mudah terkelupas";
    }
  },

  // ══════════════════════════════════════════════════
  //  BUAH-BUAHAN
  // ══════════════════════════════════════════════════
  {
    keys: ["pisang"],
    jawab: function(c) {
      var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 75;
      return "<strong>🍌 Panduan Budidaya Pisang</strong><br><br>" +
        "<strong>✅ Syarat tumbuh & keunggulan:</strong><br>" +
        "• Suhu: 27–38°C | Cocok dataran rendah tropis<br>" +
        "• Tidak perlu lahan subur, sangat adaptif<br>" +
        "• Panen 12–15 bulan, anakan terus berbuah<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h || lm>80 ? "• 🌧️ <em>Cuaca lembap</em> → penyakit layu Fusarium oxysporum (Panama disease)!<br>" : "") +
        "• Layu Panama — tidak ada obat, tanaman mati<br>" +
        "• Kumbang batang pisang merusak akar<br>" +
        "• Buah abnormal jika kekurangan kalium<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan bibit kultur jaringan bebas penyakit<br>" +
        "• Jika ada layu Panama, cabut & ganti varietas tahan<br>" +
        "• Pupuk KCl tinggi untuk kualitas buah<br>" +
        "• Varietas tahan: Cavendish, FHIA-17, Barangan";
    }
  },
  {
    keys: ["pepaya"],
    jawab: function(c) {
      return "<strong>🍈 Panduan Budidaya Pepaya</strong><br><br>" +
        "<strong>✅ Syarat tumbuh & keunggulan:</strong><br>" +
        "• Suhu: 22–32°C | Panen mulai 9–12 bulan<br>" +
        "• Cepat berproduksi dibanding buah lain<br>" +
        "• Nilai ekonomi tinggi, permintaan stabil<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Virus ringspot (PRSV) ditularkan kutu daun → daun mosaik<br>" +
        "• Busuk akar jika lahan tergenang<br>" +
        "• Layu Phytophthora saat musim hujan<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Buat lubang tanam besar, isi pupuk kompos<br>" +
        "• Buang tanaman terinfeksi virus segera<br>" +
        "• Varietas: California, Red Lady, Carisya<br>" +
        "• Panen saat 25% kulit menguning";
    }
  },
  {
    keys: ["semangka", "melon"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false;
      return "<strong>🍉 Panduan Budidaya Semangka/Melon</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 25–35°C | Kelembapan rendah 50–70%<br>" +
        "• Sinar matahari penuh, drainase sangat baik<br>" +
        "• Idealnya ditanam musim kemarau!<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        (h ? "• 🌧️ <em>Musim hujan sangat tidak ideal</em> → busuk buah & layu Fusarium!<br>" : "") +
        "• Buah hambar jika kekurangan sinar/suhu tidak cukup<br>" +
        "• Busuk pangkal batang saat lembap berlebih<br>" +
        "• Kumbang daun merusak tanaman muda<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan mulsa plastik hitam-perak wajib<br>" +
        "• Pupuk K tinggi menjelang pematangan buah<br>" +
        "• Pilih 1–2 buah per tanaman untuk kualitas terbaik<br>" +
        "• Varietas semangka: Sugar Baby, Crimson Sweet | Melon: Action 434, Glamour";
    }
  },

  // ══════════════════════════════════════════════════
  //  KONDISI CUACA & PERTANIAN
  // ══════════════════════════════════════════════════
  {
    keys: ["kemarau", "kering", "musim kering", "tidak hujan"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>☀️ Strategi Pertanian Musim Kemarau</strong><br><br>" +
        (t ? "📍 Suhu saat ini " + t + "°C — " + (t>32?"⚠️ sangat panas, prioritaskan irigasi!":"kondisi kemarau normal.") + "<br><br>" : "") +
        "<strong>✅ Tanaman yang direkomendasikan saat kemarau:</strong><br>" +
        "• 🥔 Singkong — juara tahan kering<br>" +
        "• 🌽 Jagung — dengan irigasi minimal<br>" +
        "• 🥜 Kacang tanah — adaptif lahan kering<br>" +
        "• 🌿 Kacang hijau — panen cepat 55–70 hari<br>" +
        "• 🧅 Bawang merah — butuh sinar matahari penuh<br>" +
        "• 🍉 Semangka & melon — ideal musim kering<br><br>" +
        "<strong>⚠️ Risiko musim kemarau:</strong><br>" +
        "• Kekeringan → tanaman layu, gagal panen<br>" +
        "• Hama belalang & kutu meningkat pesat<br>" +
        "• Kebakaran lahan jika ada sisa jerami<br><br>" +
        "<strong>🛠️ Solusi strategis:</strong><br>" +
        "• Buat embung/tampungan air hujan<br>" +
        "• Terapkan irigasi tetes (drip) untuk efisiensi<br>" +
        "• Mulsa jerami tebal untuk jaga kelembapan tanah<br>" +
        "• Siram sore hari untuk kurangi penguapan<br>" +
        "• Olah lahan malam/pagi hari agar tidak cepat kering";
    }
  },
  {
    keys: ["hujan", "hujan lebat", "banjir", "musim hujan", "penghujan"],
    jawab: function(c) {
      var lm = c ? c.kelembapan : 80;
      return "<strong>🌧️ Strategi Pertanian Musim Hujan</strong><br><br>" +
        (lm > 80 ? "📍 Kelembapan " + lm + "% — ⚠️ sangat lembap, risiko penyakit jamur sangat tinggi!<br><br>" : "") +
        "<strong>✅ Tanaman cocok musim hujan:</strong><br>" +
        "• 🌾 Padi sawah — memanfaatkan air hujan<br>" +
        "• 🥬 Kangkung & bayam — tumbuh subur<br>" +
        "• 🌽 Jagung (awal musim hujan saja)<br>" +
        "• 🫘 Kedelai — awal musim hujan<br><br>" +
        "<strong>⚠️ Risiko musim hujan:</strong><br>" +
        "• Genangan → akar tanaman busuk<br>" +
        "• Kelembapan tinggi → jamur, antraknosa, blast padi<br>" +
        "• Erosi dan longsor di lahan miring<br>" +
        "• Nutrisi tanah terkuras oleh air<br>" +
        "• Hama siput & bekicot berkembang pesat<br><br>" +
        "<strong>🛠️ Solusi & pencegahan:</strong><br>" +
        "• Buat parit drainase dalam di setiap sisi lahan<br>" +
        "• Tinggikan bedengan min 25–30 cm<br>" +
        "• Semprot fungisida preventif tiap 7 hari<br>" +
        "• Tabur kapur di parit untuk basmi siput<br>" +
        "• Tunda tanam cabai/tomat saat hujan deras terus";
    }
  },
  {
    keys: ["angin", "angin kencang", "badai", "topan"],
    jawab: function(c) {
      var ws = c ? c.angin : null;
      return "<strong>💨 Panduan Pertanian saat Angin Kencang</strong><br><br>" +
        (ws && ws > 20 ? "⚠️ Kecepatan angin " + ws + " km/jam — segera lakukan perlindungan tanaman!<br><br>" : "") +
        "<strong>✅ Tanaman tahan angin:</strong><br>" +
        "• 🌾 Padi varietas pendek (semi-dwarf)<br>" +
        "• 🥔 Singkong — batang fleksibel<br>" +
        "• 🥬 Kangkung, bayam — tanaman rendah<br>" +
        "• 🧅 Bawang — tidak mudah rebah<br><br>" +
        "<strong>⚠️ Tanaman rentan angin kencang:</strong><br>" +
        "• 🌽 Jagung tinggi — mudah rebah (lodging)<br>" +
        "• 🍌 Pisang — batang mudah patah<br>" +
        "• 🍅 Tomat & cabai tanpa ajir — roboh<br><br>" +
        "<strong>🛠️ Solusi perlindungan:</strong><br>" +
        "• Pasang ajir kuat dan ikat tanaman sebelum angin<br>" +
        "• Buat pagar windbreak dari bambu/tanaman pisang<br>" +
        "• Kurangi tinggi tanaman dengan pemangkasan<br>" +
        "• Panen lebih awal jika angin kencang akan datang";
    }
  },
  {
    keys: ["panas", "cuaca panas", "suhu tinggi", "terik", "gerah"],
    jawab: function(c) {
      var t = c ? c.suhu : 30; var lm = c ? c.kelembapan : 75;
      return "<strong>🌡️ Pertanian di Cuaca Panas & Lembap</strong><br><br>" +
        "📍 Suhu <strong>" + t + "°C</strong>, kelembapan <strong>" + lm + "%</strong><br><br>" +
        "<strong>✅ Tanaman yang cocok:</strong><br>" +
        "• 🌾 Padi — suhu ideal 25–30°C<br>" +
        "• 🌽 Jagung — tahan panas tropika<br>" +
        "• 🥜 Kacang tanah, kedelai<br>" +
        "• 🍌 Pisang, pepaya, singkong<br>" +
        "• 🥬 Kangkung, bayam — tumbuh cepat<br><br>" +
        "<strong>⚠️ Risiko cuaca panas:</strong><br>" +
        (t > 33 ? "• Suhu > 33°C → bunga rontok pada cabai, tomat, buncis!<br>" : "") +
        "• Penguapan tinggi → tanaman cepat layu<br>" +
        "• Serangan kutu & tungau meningkat di kemarau<br>" +
        "• Bibit muda bisa mati terbakar sinar matahari langsung<br><br>" +
        "<strong>🛠️ Solusi adaptasi panas:</strong><br>" +
        "• Siram pagi (06.00–08.00) dan sore (16.00–18.00)<br>" +
        "• Pasang paranet 50–75% untuk bibit muda<br>" +
        "• Mulsa tebal untuk kurangi penguapan tanah<br>" +
        "• Tambah pupuk kalium untuk ketahanan tanaman";
    }
  },
  {
    keys: ["dingin", "sejuk", "suhu rendah", "dataran tinggi", "pegunungan"],
    jawab: function(c) {
      var t = c ? c.suhu : 20;
      return "<strong>❄️ Pertanian di Cuaca Dingin / Dataran Tinggi</strong><br><br>" +
        (t ? "📍 Suhu " + t + "°C — " + (t<20?"✅ ideal untuk sayuran premium dataran tinggi!":"kondisi lebih hangat, pertimbangkan dataran tinggi.") + "<br><br>" : "") +
        "<strong>✅ Tanaman yang direkomendasikan:</strong><br>" +
        "• 🥦 Brokoli & kembang kol — suhu 15–20°C<br>" +
        "• 🥕 Wortel — suhu ideal 16–21°C<br>" +
        "• 🥬 Kubis & sawi — tumbuh subur di suhu dingin<br>" +
        "• 🍓 Stroberi — butuh suhu malam <15°C<br>" +
        "• 🥔 Kentang — 1.000+ mdpl<br>" +
        "• 🫛 Buncis, kapri — adaptif suhu sejuk<br><br>" +
        "<strong>⚠️ Risiko cuaca dingin:</strong><br>" +
        "• Embun beku merusak tanaman tropika<br>" +
        "• Pertumbuhan lambat jika terlalu dingin<br>" +
        "• Penyakit busuk abu (grey mold) di greenhouse<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan greenhouse/tunnel plastik<br>" +
        "• Pupuk organik tingkatkan suhu tanah<br>" +
        "• Siram pagi hari agar daun kering sebelum malam";
    }
  },
  {
    keys: ["kabut", "berkabut"],
    jawab: function(c) {
      return "<strong>🌫️ Pertanian saat Cuaca Berkabut</strong><br><br>" +
        "<strong>⚠️ Dampak kabut terhadap tanaman:</strong><br>" +
        "• Mengurangi intensitas sinar matahari<br>" +
        "• Meningkatkan kelembapan → risiko jamur naik<br>" +
        "• Fotosintesis terhambat → pertumbuhan melambat<br>" +
        "• Embun di daun bisa jadi media penyakit<br><br>" +
        "<strong>🛠️ Solusi:</strong><br>" +
        "• Semprot fungisida preventif pagi hari<br>" +
        "• Pangkas daun tua di bagian bawah untuk sirkulasi udara<br>" +
        "• Tunda penyiraman saat kabut tebal<br>" +
        "• Pastikan jarak tanam tidak terlalu rapat";
    }
  },

  // ══════════════════════════════════════════════════
  //  PERAWATAN & TEKNIS
  // ══════════════════════════════════════════════════
  {
    keys: ["pupuk", "pemupukan", "pupuk organik", "kompos"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🌱 Panduan Lengkap Pemupukan Tanaman</strong><br><br>" +
        (h ? "⚠️ Cuaca hujan saat ini → tunda pemupukan kimia, pupuk akan hanyut sia-sia!<br><br>" : "") +
        "<strong>Pupuk Makro utama:</strong><br>" +
        "• <strong>N (Urea/ZA)</strong> — pertumbuhan daun, hijau tanaman<br>" +
        "• <strong>P (TSP/SP-36)</strong> — akar kuat, bunga & biji<br>" +
        "• <strong>K (KCl/KNO3)</strong> — kualitas buah, tahan penyakit<br><br>" +
        "<strong>Pupuk Mikro penting:</strong><br>" +
        "• Ca (Kalsium) — cegah busuk ujung buah<br>" +
        "• Mg (Dolomit) — klorofil daun<br>" +
        "• Zn (Zinc) — pembungaan<br><br>" +
        "<strong>⚠️ Risiko pemupukan salah:</strong><br>" +
        "• Over dosis → tanaman terbakar, mati<br>" +
        "• Pupuk N berlebih → daun rimbun tapi tidak berbuah<br>" +
        "• Pupuk saat hujan → hanyut, boros<br><br>" +
        "<strong>🛠️ Jadwal pemupukan umum:</strong><br>" +
        "• Dasar (saat tanam): Kompos + SP-36 + KCl<br>" +
        "• Susulan 1 (2–3 MST): Urea + KCl<br>" +
        "• Susulan 2 (fase berbunga): NPK mutiara<br>" +
        "• Pupuk daun: semprotkan sore hari saat tidak hujan";
    }
  },
  {
    keys: ["hama", "pest", "serangga", "ulat", "wereng", "kutu", "belalang", "walang"],
    jawab: function(c) {
      var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 75;
      return "<strong>🐛 Panduan Pengendalian Hama Terpadu</strong><br><br>" +
        (lm > 80 || h ? "⚠️ Kelembapan tinggi saat ini → kondisi ideal untuk berkembangnya hama & penyakit!<br><br>" : "") +
        "<strong>Hama utama & pengendalian:</strong><br>" +
        "• <strong>Wereng coklat</strong> (padi) → Buprofezin, tanam serempak<br>" +
        "• <strong>Penggerek batang</strong> (padi/jagung) → Karbofuran, Fipronil<br>" +
        "• <strong>Ulat grayak</strong> (jagung/kedelai) → Bt, Klorpirifos<br>" +
        "• <strong>Kutu kebul</strong> (cabai/tomat) → Imidakloprid, Sabun insektisida<br>" +
        "• <strong>Lalat buah</strong> → Perangkap feromon Metil eugenol<br>" +
        "• <strong>Siput mas</strong> (sawah) → Molluskisida, Bebek sawah<br>" +
        "• <strong>Belalang</strong> → Insektisida, tangkap saat pagi hari<br><br>" +
        "<strong>⚠️ Risiko jika tidak ditangani:</strong><br>" +
        "• Kehilangan hasil 20–80% tergantung serangan<br>" +
        "• Hama resisten jika pestisida tidak diganti<br><br>" +
        "<strong>🛠️ Prinsip PHT (Pengendalian Hama Terpadu):</strong><br>" +
        "• Pantau rutin tiap 3–5 hari<br>" +
        "• Manfaatkan musuh alami (kumbang, laba-laba, burung hantu)<br>" +
        "• Tanam refugia (bunga Kenikir, Zinnia) di pematang<br>" +
        "• Semprot pestisida sore hari (16.00–18.00)<br>" +
        "• Rotasi bahan aktif pestisida tiap musim";
    }
  },
  {
    keys: ["penyakit tanaman", "jamur", "virus", "bakteri tanaman", "busuk", "layu", "bercak"],
    jawab: function(c) {
      var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 75;
      return "<strong>🦠 Panduan Penyakit Tanaman</strong><br><br>" +
        (h || lm > 80 ? "⚠️ Cuaca lembap saat ini → kondisi sangat mendukung penyakit jamur & bakteri!<br><br>" : "") +
        "<strong>Penyakit utama & gejalanya:</strong><br>" +
        "• <strong>Blast padi</strong> — bercak abu di daun/leher malai<br>" +
        "• <strong>Layu Fusarium</strong> — tanaman layu, akar/batang cokelat<br>" +
        "• <strong>Antraknosa</strong> — bercak hitam cekung di buah<br>" +
        "• <strong>Late blight</strong> — bercak basah cokelat, menyebar cepat<br>" +
        "• <strong>Virus kuning</strong> — daun menguning mosaik, tidak bisa sembuh<br>" +
        "• <strong>Busuk lunak bakteri</strong> — jaringan berbau busuk<br><br>" +
        "<strong>⚠️ Risiko penyakit:</strong><br>" +
        "• Menyebar cepat ke lahan sekitar<br>" +
        "• Tidak ada obat untuk penyakit virus<br>" +
        "• Kerugian total jika tidak segera ditangani<br><br>" +
        "<strong>🛠️ Pencegahan & pengendalian:</strong><br>" +
        "• Pilih benih/bibit bersertifikat sehat<br>" +
        "• Semprot fungisida preventif saat kelembapan tinggi<br>" +
        "• Buang & bakar tanaman sakit, jangan dibuang di lahan<br>" +
        "• Sterilkan alat setelah menyentuh tanaman sakit<br>" +
        "• Rotasi tanaman tiap musim untuk putus siklus penyakit";
    }
  },
  {
    keys: ["irigasi", "pengairan", "air", "siram", "drainase"],
    jawab: function(c) {
      var h = c ? c.hujan : false; var t = c ? c.suhu : 28;
      return "<strong>💧 Panduan Irigasi & Pengairan Pertanian</strong><br><br>" +
        "<strong>Kebutuhan air berbagai tanaman:</strong><br>" +
        "• 🌾 Padi sawah — selalu tergenang 5–10 cm<br>" +
        "• 🌽 Jagung — 500–800 mm/musim<br>" +
        "• 🌶️ Cabai — siram tiap hari saat kemarau<br>" +
        "• 🥔 Singkong — tahan kering, siram 1–2x/minggu<br>" +
        "• 🧅 Bawang merah — siram sore, jangan berlebih<br><br>" +
        "<strong>⚠️ Risiko masalah air:</strong><br>" +
        (h ? "• 🌧️ Cuaca hujan → hindari penggenangan berlebih, buka drainase!<br>" : "") +
        (t > 32 ? "• Suhu " + t + "°C → kebutuhan air meningkat 20–30%!<br>" : "") +
        "• Kekurangan air → tanaman layu, gagal berbuah<br>" +
        "• Kelebihan air → akar busuk, penyakit meningkat<br><br>" +
        "<strong>🛠️ Teknik irigasi efisien:</strong><br>" +
        "• Drip irrigation (tetes) — hemat air 50–70%<br>" +
        "• Leb/furrow — alirkan air ke parit antar baris<br>" +
        "• Siram pagi 06.00–08.00 atau sore 16.00–18.00<br>" +
        "• Uji kelembapan tanah: genggam — jika gembur, siram!";
    }
  },
  {
    keys: ["mulsa", "mulching"],
    jawab: function(c) {
      return "<strong>🌿 Panduan Penggunaan Mulsa</strong><br><br>" +
        "<strong>✅ Manfaat mulsa:</strong><br>" +
        "• Menjaga kelembapan tanah (hemat air 40–60%)<br>" +
        "• Menekan pertumbuhan gulma<br>" +
        "• Menjaga suhu tanah tetap stabil<br>" +
        "• Mengurangi percikan tanah ke buah/daun<br><br>" +
        "<strong>Jenis mulsa & kegunaannya:</strong><br>" +
        "• <strong>Plastik hitam-perak</strong> — cabai, tomat, melon (terbaik)<br>" +
        "• <strong>Jerami/sekam</strong> — padi, jagung, murah<br>" +
        "• <strong>Daun kering</strong> — organik, tambah humus<br>" +
        "• <strong>Plastik transparan</strong> — sterilisasi tanah (solarisasi)<br><br>" +
        "<strong>🛠️ Cara pasang mulsa plastik:</strong><br>" +
        "• Pasang saat tanah lembap setelah diolah<br>" +
        "• Buat lubang tanam sesuai jarak yang diinginkan<br>" +
        "• Tepi plastik dikubur atau dijepit bambu";
    }
  },
  {
    keys: ["rotasi", "rotasi tanaman", "gilir tanam"],
    jawab: function(c) {
      return "<strong>🔄 Panduan Rotasi Tanaman</strong><br><br>" +
        "<strong>✅ Mengapa rotasi tanaman penting?</strong><br>" +
        "• Memutus siklus hama & penyakit di tanah<br>" +
        "• Menjaga keseimbangan nutrisi tanah<br>" +
        "• Meningkatkan struktur dan kesuburan tanah<br>" +
        "• Mengurangi ketergantungan pada pestisida<br><br>" +
        "<strong>🛠️ Pola rotasi yang dianjurkan:</strong><br>" +
        "• Padi → Jagung/Kedelai → Sayuran<br>" +
        "• Cabai → Kubis → Bawang merah<br>" +
        "• Tomat → Jagung → Kacang-kacangan<br><br>" +
        "<strong>⚠️ Jangan ditanam berturutan:</strong><br>" +
        "• Sesama Solanaceae (cabai-tomat-terong)<br>" +
        "• Sesama Cucurbitaceae (timun-semangka-melon)<br>" +
        "• Sesama Liliaceae (bawang merah-bawang putih)";
    }
  },
  {
    keys: ["bibit", "benih", "semai", "persemaian"],
    jawab: function(c) {
      return "<strong>🌱 Panduan Pembibitan & Persemaian</strong><br><br>" +
        "<strong>✅ Langkah persemaian yang benar:</strong><br>" +
        "• Gunakan benih bersertifikat & berlabel resmi<br>" +
        "• Media semai: cocopeat + kompos + tanah (1:1:1)<br>" +
        "• Sterilkan media semai sebelum digunakan<br>" +
        "• Siram pagi hari, jaga media lembap tidak becek<br><br>" +
        "<strong>⚠️ Risiko pembibitan:</strong><br>" +
        "• Damping off (rebah kecambah) di media terlalu basah<br>" +
        "• Bibit etiolasi (kurus tinggi) jika kurang cahaya<br>" +
        "• Serangan kutu & tungau pada bibit muda<br><br>" +
        "<strong>🛠️ Tips sukses pembibitan:</strong><br>" +
        "• Rendam benih dalam air hangat 30 menit sebelum semai<br>" +
        "• Gunakan tray semai atau polybag kecil<br>" +
        "• Beri naungan 50% untuk cegah terik langsung<br>" +
        "• Pindah tanam saat 4–5 daun (3–4 minggu)";
    }
  },
  {
    keys: ["panen", "pasca panen", "pascapanen", "simpan hasil", "jual"],
    jawab: function(c) {
      return "<strong>🌾 Panduan Panen & Pascapanen</strong><br><br>" +
        "<strong>✅ Tanda-tanda siap panen:</strong><br>" +
        "• Padi: 95% gabah menguning, rambut cokelat<br>" +
        "• Jagung: rambut tongkol cokelat kering, biji keras<br>" +
        "• Cabai: warna merah merata, buah keras<br>" +
        "• Tomat: 80% kulit merah/oranye merata<br>" +
        "• Bawang: 60–70% daun rebah<br><br>" +
        "<strong>⚠️ Risiko pascapanen:</strong><br>" +
        "• Jamur aflatoksin pada gabah/jagung lembap<br>" +
        "• Busuk buah jika tidak segera dipasarkan<br>" +
        "• Harga jatuh saat panen raya bersamaan<br><br>" +
        "<strong>🛠️ Tips pascapanen:</strong><br>" +
        "• Panen pagi hari untuk kualitas terbaik<br>" +
        "• Jemur gabah hingga kadar air <14%<br>" +
        "• Simpan di tempat sejuk, kering, sirkulasi baik<br>" +
        "• Jual bertahap, jangan sekaligus saat harga rendah";
    }
  },
  {
    keys: ["kelapa sawit", "sawit"],
    jawab: function(c) {
      var lm = c ? c.kelembapan : 75; var t = c ? c.suhu : 28;
      return "<strong>🌴 Panduan Budidaya Kelapa Sawit</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 24–32°C | Curah hujan: 1.500–2.500 mm/tahun<br>" +
        "• Lahan datar/berlereng ringan, tidak tergenang<br>" +
        "• pH tanah: 4,0–6,0 | Dataran rendah < 500 mdpl<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Ganoderma — penyakit busuk pangkal batang mematikan<br>" +
        "• Ulat api & ulat kantung merusak daun<br>" +
        "• Kekeringan panjang → produksi TBS turun<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Panen TBS tiap 2 minggu saat kandungan minyak optimal<br>" +
        "• Aplikasikan pupuk 4x/tahun sesuai analisis daun<br>" +
        "• Kendalikan gulma di piringan pohon<br>" +
        "• Laporkan gejala Ganoderma ke PPL segera";
    }
  },
  {
    keys: ["kopi"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>☕ Panduan Budidaya Kopi</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Arabika: suhu 15–24°C, 1.000–2.000 mdpl<br>" +
        "• Robusta: suhu 24–30°C, 400–800 mdpl<br>" +
        "• Curah hujan: 1.500–3.000 mm/tahun<br>" +
        "• pH tanah: 5,0–6,5<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Karat daun (Hemileia) — penyakit utama kopi arabika<br>" +
        "• Penggerek buah kopi (PBKo) merusak biji<br>" +
        "• Kekeringan saat berbunga → gugur bunga<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Tanam pohon naungan (lamtoro, sengon)<br>" +
        "• Semprot fungisida Oksiklorida tembaga untuk karat daun<br>" +
        "• Panen petik merah selektif untuk kualitas terbaik<br>" +
        "• Proses basah (wet process) untuk arabika premium";
    }
  },
  {
    keys: ["coklat", "kakao", "cacao"],
    jawab: function(c) {
      return "<strong>🍫 Panduan Budidaya Kakao</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 25–30°C | Curah hujan: 1.100–3.000 mm/tahun<br>" +
        "• Butuh naungan 30–50% saat muda<br>" +
        "• pH tanah: 6,0–7,5 | Dataran rendah s/d 700 mdpl<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Busuk buah (Phytophthora) — kehilangan hingga 30–40% buah<br>" +
        "• Penggerek buah kakao (PBK) — biji tidak berkembang<br>" +
        "• VSD (Vascular Streak Dieback) — cabang mengering<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Panen sering untuk kurangi sumber infeksi<br>" +
        "• Sanitasi kebun — buang buah busuk jauh dari pohon<br>" +
        "• Okulasi (sambung pucuk) dengan klon unggul: MCC01-02, Sulawesi 1";
    }
  },
  {
    keys: ["tebu", "gula"],
    jawab: function(c) {
      return "<strong>🌿 Panduan Budidaya Tebu</strong><br><br>" +
        "<strong>✅ Syarat tumbuh optimal:</strong><br>" +
        "• Suhu: 24–30°C | Curah hujan: 1.100–1.500 mm/tahun<br>" +
        "• Tanah: lempung berpasir, subur, drainase baik<br>" +
        "• Butuh musim kering saat pematangan (tingkatkan sukrosa)<br><br>" +
        "<strong>⚠️ Risiko yang perlu diwaspadai:</strong><br>" +
        "• Penggerek batang — batang berongga<br>" +
        "• Luka api (smut) — malai berubah menjadi massa hitam<br>" +
        "• Layu bakteri Ratoon Stunting Disease (RSD)<br><br>" +
        "<strong>🛠️ Solusi & Tips:</strong><br>" +
        "• Gunakan bibit dari lahan bebas penyakit<br>" +
        "• Panen saat kadar sukrosa tertinggi (musim kemarau)<br>" +
        "• Aplikasikan nitrogen bertahap untuk batang kekar";
    }
  },

  // ══════════════════════════════════════════════════
  //  PERTANYAAN UMUM PETANI
  // ══════════════════════════════════════════════════
  {
    keys: ["rekomendasi", "cocok", "apa yang cocok", "tanaman apa", "tanam apa", "mau tanam", "enaknya tanam", "bagus tanam"],
    jawab: function(c) {
      var t = c ? c.suhu : 28; var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 75;
      var rekomen = [];
      if (t >= 24 && t <= 32 && !h)  rekomen.push("🌾 Padi (sawah)", "🌽 Jagung", "🌶️ Cabai", "🧅 Bawang merah");
      if (t >= 24 && t <= 32 && h)   rekomen.push("🌾 Padi (manfaatkan hujan)", "🥜 Kedelai", "🥬 Kangkung", "🌽 Jagung (awal hujan)");
      if (t < 22)                     rekomen.push("🥦 Brokoli", "🥕 Wortel", "🥔 Kentang", "🥬 Kubis");
      if (t > 32)                     rekomen.push("🥔 Singkong", "🌿 Kangkung", "🍌 Pisang", "🥜 Kacang hijau");
      if (!rekomen.length)            rekomen.push("🌽 Jagung", "🥔 Singkong", "🌿 Kangkung", "🥜 Kacang tanah");
      return "<strong>📋 Rekomendasi Tanaman Berdasarkan Kondisi Cuaca</strong><br><br>" +
        (c ? "📍 Data BMKG: suhu <strong>" + t + "°C</strong>, kelembapan <strong>" + lm + "%</strong>, " + (h?"⚠️ potensi hujan":"☀️ cerah/berawan") + "<br><br>" : "") +
        "<strong>✅ Tanaman yang paling cocok saat ini:</strong><br>" +
        rekomen.map(function(r){ return "• " + r; }).join("<br>") + "<br><br>" +
        "<strong>⚠️ Yang perlu diperhatikan:</strong><br>" +
        (h ? "• Musim hujan: siapkan drainase lahan sebelum tanam<br>" : "") +
        (t > 30 ? "• Suhu panas: siram lebih sering, gunakan mulsa<br>" : "") +
        "• Sesuaikan dengan jenis tanah & ketersediaan air Anda<br><br>" +
        "<strong>💡 Tips:</strong> Tanya lebih spesifik untuk satu tanaman agar saya bisa berikan panduan lengkap!";
    }
  },
  {
    keys: ["musim tanam", "kapan tanam", "waktu tanam", "jadwal tanam"],
    jawab: function(c) {
      return "<strong>📅 Panduan Musim & Waktu Tanam</strong><br><br>" +
        "<strong>Kalender tanam umum Indonesia:</strong><br>" +
        "• <strong>Oktober–Desember</strong> (awal hujan): Padi MH, Jagung, Kedelai<br>" +
        "• <strong>Januari–Maret</strong> (puncak hujan): Padi MH, Kangkung, Bayam<br>" +
        "• <strong>April–Juni</strong> (akhir hujan): Padi MK1, Bawang merah, Cabai<br>" +
        "• <strong>Juli–September</strong> (kemarau): Jagung MK2, Kacang tanah, Semangka<br><br>" +
        "<strong>⚠️ Risiko tanam tidak tepat waktu:</strong><br>" +
        "• Tanam padi kemarau tanpa irigasi → puso<br>" +
        "• Tanam bawang merah musim hujan → busuk umbi<br>" +
        "• Terlambat tanam jagung → harga jual rendah<br><br>" +
        "<strong>🛠️ Tips perencanaan:</strong><br>" +
        "• Pantau kalender tanam BMKG-Kementan di daerah Anda<br>" +
        "• Sesuaikan varietas dengan panjang musim<br>" +
        "• Tanam serempak se-hamparan untuk tekan hama";
    }
  },
  {
    keys: ["modal", "untung", "rugi", "harga", "jual", "ekonomi", "bisnis tani"],
    jawab: function(c) {
      return "<strong>💰 Analisis Ekonomi Pertanian</strong><br><br>" +
        "<strong>Komoditas dengan nilai ekonomi tinggi:</strong><br>" +
        "• 🌶️ Cabai — harga fluktuatif, bisa sangat tinggi<br>" +
        "• 🧅 Bawang merah — stabil, permintaan tinggi<br>" +
        "• 🍅 Tomat — marjin baik jika musim tepat<br>" +
        "• 🍓 Stroberi (dataran tinggi) — premium<br>" +
        "• 🥦 Brokoli/melon — pasar supermarket<br><br>" +
        "<strong>⚠️ Risiko bisnis pertanian:</strong><br>" +
        "• Harga anjlok saat panen raya bersamaan<br>" +
        "• Gagal panen karena cuaca ekstrem<br>" +
        "• Modal pupuk & pestisida terus naik<br><br>" +
        "<strong>🛠️ Strategi meminimalkan risiko:</strong><br>" +
        "• Diversifikasi tanaman (jangan satu jenis saja)<br>" +
        "• Kemitraan dengan pabrik/pengepul sebelum tanam<br>" +
        "• Bergabung dengan kelompok tani untuk harga kolektif<br>" +
        "• Pertimbangkan pertanian organik untuk harga premium";
    }
  },
  {
    keys: ["organik", "pertanian organik", "tanpa pestisida", "alami"],
    jawab: function(c) {
      return "<strong>🌿 Panduan Pertanian Organik</strong><br><br>" +
        "<strong>✅ Keunggulan pertanian organik:</strong><br>" +
        "• Harga jual 30–100% lebih tinggi<br>" +
        "• Ramah lingkungan & berkelanjutan<br>" +
        "• Tanah semakin subur jangka panjang<br><br>" +
        "<strong>🛠️ Cara memulai pertanian organik:</strong><br>" +
        "• Pupuk: kompos, bokashi, pupuk hijau, POC<br>" +
        "• Pestisida nabati: ekstrak nimba, bawang putih, cabai<br>" +
        "• Pengendalian hama biologis: Trichoderma, Bt<br>" +
        "• Masa konversi: 2–3 musim tanam<br><br>" +
        "<strong>⚠️ Risiko pertanian organik:</strong><br>" +
        "• Hasil lebih rendah saat masa transisi<br>" +
        "• Hama lebih sulit dikendalikan tanpa kimia<br>" +
        "• Butuh pasar khusus organik bersertifikat<br><br>" +
        "<strong>💡 Tips:</strong> Daftarkan ke Lembaga Sertifikasi Organik (LSO) untuk akses pasar premium!";
    }
  },
  {
    keys: ["ph tanah", "tanah asam", "tanah basa", "kapur", "dolomit"],
    jawab: function(c) {
      return "<strong>🧪 Panduan pH Tanah untuk Pertanian</strong><br><br>" +
        "<strong>✅ pH ideal berbagai tanaman:</strong><br>" +
        "• Padi: 5,5–7,0 | Jagung: 5,6–7,5<br>" +
        "• Cabai/Tomat: 5,5–6,8 | Kentang: 5,0–6,5<br>" +
        "• Bawang merah: 5,6–7,0 | Kedelai: 5,8–7,0<br><br>" +
        "<strong>⚠️ Dampak pH tidak tepat:</strong><br>" +
        "• Tanah terlalu asam (<5,5) → unsur Al & Mn beracun<br>" +
        "• Tanah terlalu basa (>7,5) → besi & mangan tidak tersedia<br>" +
        "• Tanaman kerdil & daun menguning<br><br>" +
        "<strong>🛠️ Cara mengatasi:</strong><br>" +
        "• Tanah asam: tambah kapur dolomit 1–2 ton/ha<br>" +
        "• Tanah basa: tambah belerang (sulfur) atau kompos<br>" +
        "• Ukur pH dengan soil tester sebelum tanam<br>" +
        "• Aplikasikan kapur 2–4 minggu sebelum tanam";
    }
  },
  {
    keys: ["suhu klaten", "klaten", "suhu semarang", "semarang", "suhu jogja", "jogja", "suhu solo", "solo", "suhu kebumen", "kebumen", "suhu purworejo"],
    jawab: function(c) {
      var t = c ? c.suhu : null; var h = c ? c.hujan : false; var lm = c ? c.kelembapan : 80;
      var lokasi = currentWeatherData ? ((currentWeatherData.lokasi||{}).kotkab || "lokasi Anda") : "lokasi Anda";
      return "<strong>🌡️ Rekomendasi Tanaman untuk " + esc(lokasi) + "</strong><br><br>" +
        (t ? "📍 Data BMKG saat ini: suhu <strong>" + t + "°C</strong>, kelembapan <strong>" + lm + "%</strong>, " + (h?"⚠️ potensi hujan":"☀️ cerah/berawan") + "<br><br>" :
             "📍 Untuk data cuaca real-time, pilih lokasi Anda terlebih dahulu.<br><br>") +
        "<strong>✅ Tanaman cocok berdasarkan kondisi:</strong><br>" +
        (t && t >= 24 && t <= 30 && !h ? "• 🌾 Padi (sawah irigasi)<br>• 🌽 Jagung<br>• 🌶️ Cabai merah<br>• 🧅 Bawang merah<br>• 🥬 Kangkung & bayam" :
         t && h ? "• 🌾 Padi (manfaatkan air hujan)<br>• 🌽 Jagung (awal hujan)<br>• 🫘 Kedelai<br>• 🥬 Kangkung & bayam" :
         "• 🌽 Jagung<br>• 🥔 Singkong<br>• 🌿 Kangkung<br>• 🥜 Kacang tanah") + "<br><br>" +
        "<strong>⚠️ Yang perlu diwaspadai:</strong><br>" +
        (h ? "• Curah hujan tinggi → siapkan drainase lahan<br>" : "") +
        (lm > 80 ? "• Kelembapan " + lm + "% → risiko jamur & penyakit tanaman meningkat<br>" : "") +
        "• Selalu pantau prakiraan BMKG untuk perencanaan tanam<br><br>" +
        "<strong>💡 Tips:</strong> Muat data cuaca BMKG lokasi spesifik Anda untuk rekomendasi yang lebih akurat!";
    }
  },
  {
    keys: ["prakiraan cuaca", "ramalan cuaca", "perkiraan cuaca", "prediksi cuaca", "pannen cuaca", "panen cuaca", "info cuaca", "kondisi cuaca", "cuaca besok", "cuaca hari ini", "cuaca minggu ini", "cuaca sekarang", "cuaca buruk", "cuaca bagus", "cuaca ekstrem", "peringatan cuaca", "bmkg hari ini"],
    jawab: function(c) {
      var strip = c ? (
        "📍 <strong>Kondisi Cuaca Terkini (Data BMKG):</strong><br>" +
        "• 🌡️ Suhu: <strong>" + (c.suhu || "-") + "°C</strong>" + (c.suhu > 33 ? " — ⚠️ sangat panas!" : c.suhu < 20 ? " — ❄️ sejuk" : " — normal") + "<br>" +
        "• 💧 Kelembapan: <strong>" + (c.kelembapan || "-") + "%</strong>" + (c.kelembapan > 85 ? " — ⚠️ sangat lembap, waspadai jamur" : "") + "<br>" +
        "• 💨 Angin: <strong>" + (c.angin || 0) + " km/jam</strong>" + (c.angin > 30 ? " — ⚠️ kencang!" : "") + "<br>" +
        "• 🌦️ Kondisi: <strong>" + (c.desc || "tidak tersedia") + "</strong><br>" +
        (c.hujan ? "• ☔ Hujan diprakirakan hari ini — siapkan drainase!<br>" : "") +
        "<br>"
      ) : "ℹ️ <em>Pilih lokasi terlebih dahulu untuk melihat data cuaca BMKG real-time.</em><br><br>";
      return "🌤️ <strong>Prakiraan & Info Cuaca Pertanian (BMKG)</strong><br><br>" +
        strip +
        "<strong>📅 Cara Membaca Prakiraan BMKG untuk Petani:</strong><br>" +
        "• <strong>Cuaca 1–3 hari ke depan</strong> → patokan kegiatan harian (semprot, panen, olah tanah)<br>" +
        "• <strong>Cuaca 4–7 hari ke depan</strong> → rencana tanam, pemupukan, irigasi<br><br>" +
        "<strong>⚠️ Peringatan yang Perlu Diwaspadai Petani:</strong><br>" +
        "• 🌧️ <strong>Hujan Lebat</strong> — banjir, erosi, penyakit jamur, busuk akar<br>" +
        "• 🌪️ <strong>Angin > 30 km/jam</strong> — jagung, pisang, tomat rawan roboh<br>" +
        "• ☀️ <strong>Suhu > 35°C</strong> — bunga rontok, penguapan tinggi<br>" +
        "• 🌫️ <strong>Kelembapan > 85%</strong> — ledakan penyakit jamur & blast padi<br><br>" +
        "<strong>📲 Tips:</strong> Klik <em>🔔 Peringatan</em> di pojok kanan atas untuk Peringatan Dini BMKG terkini.";
    }
  },
  {
    keys: ["halo", "hai", "hi", "selamat", "apa kabar", "help", "bantuan", "bisa apa"],
    jawab: function(c) {
      return "👋 <strong>Halo! Saya TaniCuaca</strong> — asisten pertanian berbasis data BMKG.<br><br>" +
        "Saya bisa menjawab pertanyaan tentang:<br><br>" +
        "<strong>🌱 Tanaman Pangan:</strong> padi, jagung, kedelai, kacang tanah, singkong<br>" +
        "<strong>🥬 Sayuran:</strong> cabai, tomat, bawang, kangkung, wortel, kubis, terong<br>" +
        "<strong>🍌 Buah:</strong> pisang, pepaya, semangka, melon<br>" +
        "<strong>🌴 Perkebunan:</strong> kelapa sawit, kopi, kakao, tebu<br><br>" +
        "<strong>🌦️ Cuaca & Pertanian:</strong><br>" +
        "• Dampak hujan/kemarau/angin/panas terhadap tanaman<br>" +
        "• Rekomendasi tanaman sesuai kondisi cuaca BMKG<br>" +
        "• Jadwal & musim tanam yang tepat<br><br>" +
        "<strong>🛠️ Teknis Budidaya:</strong><br>" +
        "• Hama, penyakit, pupuk, irigasi, mulsa, rotasi<br>" +
        "• Pascapanen & strategi jual hasil pertanian<br><br>" +
        "Coba tanyakan: <em>\"Dengan suhu Klaten enaknya tanam apa?\"</em> 🌾";
    }
  },
   {
    keys: ["panduan padi", "cara menanam padi", "budidaya padi lengkap", "tanam padi dari awal", "prosedur tanam padi", "padi dari semai sampai panen", "padi step by step"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      return "<strong>🌾 PANDUAN LENGKAP BUDIDAYA PADI</strong><br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & SEMAI (0–25 HST)</strong><br>" +
        "• Olah tanah dengan bajak sawah 2–3 kali hingga lumpur halus<br>" +
        "• Buat petakan sawah ukuran 10×20 m, saluran keliling 30 cm<br>" +
        "• Semai benih padi di bedengan: 40–50 kg benih per hektar<br>" +
        "• Benih direndam 24 jam, diperam 24 jam, lalu semai merata<br>" +
        "• Umur bibit siap tanam: 21–25 hari (tinggi 15–20 cm)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (25–30 HST)</strong><br>" +
        "• Tanam sistem legowo 2:1 (jarak 25×12,5 cm) atau jajar legowo<br>" +
        "• Tanam 2–3 bibit per lubang, kedalaman 2–3 cm<br>" +
        "• Pastikan air menggenang 2–3 cm saat tanam<br>" +
        "• Tanam pagi/sore hari, hindari siang terik<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (30–90 HST)</strong><br>" +
        "• Pemupukan dasar (saat tanam): Urea 100 kg/ha + SP-36 100 kg + KCl 50 kg<br>" +
        "• Pemupukan susulan 1 (30 HST): Urea 75 kg + KCl 50 kg<br>" +
        "• Pemupukan susulan 2 (45 HST): Urea 75 kg<br>" +
        "• Pengairan: genang 2–5 cm, keringkan 7 hari sebelum panen<br>" +
        "• Siang-siang (selep) menggunakan gasrok setiap 10 hari<br>" +
        "• Pantau hama: wereng coklat (semprot Buprofezin), tikus (umpan beracun)<br><br>" +
        (hujan ? "<strong>⚠️ PERINGATAN CUACA HARI INI:</strong> Hujan saat fase pengisian malai meningkatkan risiko blast padi! Semprot fungisida Tricyclazole preventif.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (110–130 HST)</strong><br>" +
        "• Ciri siap panen: 95% gabah kuning keemasan, malai menunduk<br>" +
        "• Panen dengan sabit, potong 15–20 cm di bawah malai<br>" +
        "• Panen pagi hari (07.00–10.00) saat kadar air stabil<br>" +
        "• Jemur gabah 1–3 hari hingga kadar air <14%<br>" +
        "• Simpan dalam karung goni di tempat kering, ganjal kayu<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 5–8 ton GKP per hektar (varietas unggul)";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  JAGUNG
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan jagung", "cara menanam jagung", "budidaya jagung lengkap", "tanam jagung dari awal", "prosedur tanam jagung", "jagung step by step"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🌽 PANDUAN LENGKAP BUDIDAYA JAGUNG</strong><br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & BENIH (0–7 HST)</strong><br>" +
        "• Olah tanah dengan traktor/cangkul sedalam 25–30 cm<br>" +
        "• Buat bedengan lebar 100–120 cm, tinggi 20 cm<br>" +
        "• pH tanah ideal: 5,6–7,5 (kapur jika terlalu asam)<br>" +
        "• Pilih benih varietas unggul: Bisi-18, Pioneer P27, NK22<br>" +
        "• Rendam benih dalam fungisida (Dithane M-45) 15 menit sebelum tanam<br>" +
        "• Perkecambahan: 3–5 hari dengan suhu 25–30°C<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (7–14 HST)</strong><br>" +
        "• Jarak tanam: 75×25 cm (satu lubang satu biji)<br>" +
        "• Kedalaman tanam: 2–4 cm, jangan terlalu dalam<br>" +
        "• Tanam saat musim kemarau atau awal musim hujan<br>" +
        "• 1 hektar membutuhkan ±25 kg benih<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (15–85 HST)</strong><br>" +
        "• Pemupukan dasar (saat tanam): NPK Phonska 200 kg/ha<br>" +
        "• Pemupukan susulan 1 (20–25 HST): Urea 150 kg/ha<br>" +
        "• Pemupukan susulan 2 (40–45 HST): Urea 100 kg/ha + KCl 50 kg<br>" +
        "• Penyiangan gulma manual setiap 2 minggu<br>" +
        "• Pembumbunan (meninggikan tanah sekitar batang) saat 30 HST<br>" +
        "• Hama utama: ulat grayak (Spodoptera) → semprot Klorpirifos<br>" +
        "• Penyakit: bulai (daun putih) → cabut & bakar tanaman sakit<br><br>" +
        (t && t > 33 ? "<strong>⚠️ PERINGATAN SUHU TINGGI:</strong> Suhu >33°C menyebabkan penyerbukan gagal! Siram sore hari dan aplikasikan mulsa jerami.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (85–110 HST)</strong><br>" +
        "• Ciri siap panen: rambut tongkol cokelat kering, biji keras<br>" +
        "• Panen saat kadar air 25–30% untuk jagung segar<br>" +
        "• Untuk jagung kering, biarkan di lahan hingga kadar air <18%<br>" +
        "• Kupas kelobot, jemur 3–5 hari hingga kadar air <14%<br>" +
        "• Simpan di karung anyam plastik, jangan di plastik kedap<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 7–12 ton pipilan kering per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  CABAI
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan cabai", "cara menanam cabai", "budidaya cabai lengkap", "tanam cabai dari awal", "prosedur tanam cabai", "cabai step by step", "panduan cabe", "cara menanam cabe"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      var lm = c ? c.kelembapan : 75;
      return "<strong>🌶️ PANDUAN LENGKAP BUDIDAYA CABAI</strong><br><br>" +
        "<strong>📅 FASE 1: PERSEMAIAN (0–30 HST)</strong><br>" +
        "• Media semai: cocopeat + kompos + tanah (1:1:1)<br>" +
        "• Rendam benih dalam air hangat 30 menit, lalu tiriskan<br>" +
        "• Tabur benih di tray semai, tutup tipis tanah<br>" +
        "• Letakkan di tempat teduh dengan naungan paranet 50%<br>" +
        "• Siram pagi hari dengan spray halus (jangan becek)<br>" +
        "• Bibit siap pindah tanam: 25–30 hari (4–5 daun, tinggi 10–15 cm)<br><br>" +
        "<strong>📅 FASE 2: PERSIAPAN LAHAN & PENANAMAN (30–35 HST)</strong><br>" +
        "• Olah tanah sedalam 30 cm, bersihkan gulma & batu<br>" +
        "• Buat bedengan lebar 100 cm, tinggi 30 cm, panjang disesuaikan<br>" +
        "• Pasang mulsa plastik hitam-perak (sisi perak di atas)<br>" +
        "• Jarak tanam: 60×60 cm atau 70×60 cm untuk varietas tinggi<br>" +
        "• Buat lubang tanam dengan diameter 5 cm di mulsa<br>" +
        "• Tanam bibit sore hari, lalu siram sampai basah<br>" +
        "• Pasang ajir bambu setinggi 80–100 cm untuk perambat<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (35–70 HST)</strong><br>" +
        "• Pemupukan dasar (lubang tanam): pupuk kandang 5 ton/ha + SP-36 100 kg<br>" +
        "• Pemupukan susulan 1 (15 HST): NPK 16-16-16 150 kg/ha<br>" +
        "• Pemupukan susulan 2 (30 HST): NPK + KCl 100 kg/ha<br>" +
        "• Pemupukan susulan 3 (45 HST): NPK + ZA 100 kg/ha<br>" +
        "• Pangkas tunas air (wiwil) di ketiak daun setiap minggu<br>" +
        "• Siram pagi & sore saat kemarau, kurangi saat hujan<br>" +
        "• Hama: kutu kebul (Imidakloprid), thrips (Abanektin)<br>" +
        "• Penyakit: antraknosa (Mankozeb 80% WP tiap 7 hari)<br><br>" +
        ((hujan || lm > 85) ? "<strong>⚠️ PERINGATAN KELEMBAPAN TINGGI!</strong> Risiko antraknosa & phytophthora sangat tinggi! Semprot fungisida preventif 3 hari sekali.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (70–120 HST)</strong><br>" +
        "• Panen pertama umur 65–80 HST, selanjutnya tiap 3–5 hari<br>" +
        "• Ciri panen: warna merah 95%, buah keras, tangkai lepas<br>" +
        "• Petik dengan gagang buah 0,5 cm, jangan ditarik kasar<br>" +
        "• Sortir cabai busuk/bercak hitam, jangan dicampur<br>" +
        "• Simpan di keranjang berventilasi, jangan plastik tertutup<br>" +
        "• Untuk awet: simpan di kulkas 10–12°C (tahan 1–2 minggu)<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 15–30 ton per hektar (tergantung varietas)";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  BAWANG MERAH
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan bawang merah", "cara menanam bawang merah", "budidaya bawang merah lengkap", "tanam bawang merah dari awal", "prosedur tanam bawang merah", "bawang merah step by step"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      return "<strong>🧅 PANDUAN LENGKAP BUDIDAYA BAWANG MERAH</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Bawang merah HARUS ditanam di MUSIM KEMARAU! Hujan akan menyebabkan gagal panen.<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & BIBIT (0–7 HST)</strong><br>" +
        "• Olah tanah + buat bedengan lebar 120 cm, tinggi 30 cm<br>" +
        "• pH tanah ideal: 5,6–7,0 (kapur jika terlalu asam)<br>" +
        "• Pilih bibit umbi: varietas Bima Brebes, Trisula, Bangkok<br>" +
        "• Potong 1/3 pucuk umbi untuk merangsang tunas<br>" +
        "• Rendam bibit dalam fungisida (Dithane M-45) 15 menit<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (7–14 HST)</strong><br>" +
        "• Jarak tanam: 20×20 cm (satu lubang satu umbi)<br>" +
        "• Kedalaman tanam: 1/3 umbi tertanam, 2/3 di atas tanah<br>" +
        "• Tanam sore hari, lalu siram<br>" +
        "• 1 hektar membutuhkan ±800–1.000 kg bibit umbi<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (15–60 HST)</strong><br>" +
        "• Pemupukan dasar (saat tanam): pupuk kandang 10 ton/ha<br>" +
        "• Pemupukan susulan 1 (10 HST): Urea 100 kg/ha + SP-36 100 kg<br>" +
        "• Pemupukan susulan 2 (25 HST): Urea 75 kg/ha + KCl 50 kg<br>" +
        "• Pemupukan susulan 3 (40 HST): KCl 50 kg/ha<br>" +
        "• Siram sore hari, jangan sampai tergenang (bawang anti becek)<br>" +
        "• Pantau hama: ulat bawang (semprot Bt atau Klorpirifos)<br>" +
        "• Penyakit: layu Fusarium (cabut & bakar tanaman sakit)<br><br>" +
        (hujan ? "<strong>⚠️ PERINGATAN!</strong> Hujan saat masa tanam bawang sangat berbahaya! Segera tutup bedengan dengan plastik transparan jika hujan turun.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (60–75 HST)</strong><br>" +
        "• Ciri panen: 60–70% daun rebah, umbi padat & mengkilap<br>" +
        "• Panen pagi hari saat tanah kering, cabut hati-hati<br>" +
        "• Jemur 2–3 hari di bawah sinar matahari, balik tiap 4 jam<br>" +
        "• Potong akar & daun, sisakan 2 cm dari umbi<br>" +
        "• Simpan di anyaman bambu di tempat kering & teduh<br>" +
        "• Bawang kualitas bagus bisa tahan 2–3 bulan<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 10–20 ton umbi basah per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  KENTANG
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan kentang", "cara menanam kentang", "budidaya kentang lengkap", "tanam kentang dari awal", "prosedur tanam kentang", "kentang step by step"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🥔 PANDUAN LENGKAP BUDIDAYA KENTANG</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Kentang cocok di DATARAN TINGGI (>800 mdpl) dengan suhu 15–20°C.<br><br>" +
        (t && t > 25 ? "⚠️ Suhu saat ini " + t + "°C — terlalu panas untuk kentang! Hanya varietas tropis tertentu yang bisa tumbuh.<br><br>" : "") +
        "<strong>📅 FASE 1: PERSIAPAN BIBIT (0–14 HST)</strong><br>" +
        "• Gunakan bibit G2/G3 dari balai benih bersertifikat<br>" +
        "• Potong umbi bibit, setiap potongan punya 1–2 mata tunas<br>" +
        "• Rendam potongan bibit dalam fungisida (Dithane M-45)<br>" +
        "• Jemur bibit di tempat teduh 1–2 hari hingga luka mengering<br>" +
        "• Perkecambahan akan muncul setelah 10–14 hari<br><br>" +
        "<strong>📅 FASE 2: PERSIAPAN LAHAN & PENANAMAN (14–21 HST)</strong><br>" +
        "• Olah tanah + buat bedengan lebar 100 cm, tinggi 40 cm<br>" +
        "• pH tanah ideal: 5,0–6,5 (bisa tambah kapur jika terlalu asam)<br>" +
        "• Jarak tanam: 70×25 cm atau 60×30 cm<br>" +
        "• Kedalaman tanam: 5–10 cm, mata tunas menghadap ke atas<br>" +
        "• Tanam sore hari, lalu siram<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (21–90 HST)</strong><br>" +
        "• Pemupukan dasar (lubang tanam): pupuk kandang 10 ton/ha<br>" +
        "• Pemupukan susulan 1 (20 HST): Urea 100 kg + SP-36 150 kg + KCl 100 kg<br>" +
        "• Pemupukan susulan 2 (40 HST): NPK 100 kg + KCl 50 kg<br>" +
        "• Pembumbunan (menambah tanah) saat 30 HST & 50 HST<br>" +
        "• Siram pagi hari, hindari daun basah malam hari<br>" +
        "• Hama utama: kutu daun (Imidakloprid), ulat tanah (Karbofuran)<br>" +
        "• PENYAKIT PALING BERBAHAYA: Late blight (Phytophthora) → semprot Mankozeb preventif tiap 7 hari<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (90–120 HST)</strong><br>" +
        "• Ciri panen: daun menguning & mengering, kulit umbi keras<br>" +
        "• Hentikan penyiraman 2 minggu sebelum panen<br>" +
        "• Panen saat tanah kering, gunakan garpu/angkul hati-hati<br>" +
        "• Jangan panen saat hujan → umbi mudah busuk<br>" +
        "• Jemur 1–2 hari di tempat teduh, jangan langsung matahari<br>" +
        "• Simpan di tempat gelap, kering, suhu 10–15°C<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 20–30 ton per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  TOMAT
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan tomat", "cara menanam tomat", "budidaya tomat lengkap", "tanam tomat dari awal", "prosedur tanam tomat", "tomat step by step"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🍅 PANDUAN LENGKAP BUDIDAYA TOMAT</strong><br><br>" +
        "<strong>📅 FASE 1: PERSEMAIAN (0–25 HST)</strong><br>" +
        "• Media semai: cocopeat + kompos + tanah (1:1:1)<br>" +
        "• Tabur benih di tray semai, tutup tipis tanah<br>" +
        "• Letakkan di tempat teduh, suhu ideal 20–27°C<br>" +
        "• Siram pagi hari dengan spray halus<br>" +
        "• Bibit siap pindah: 21–28 hari (tinggi 10–15 cm, 4 daun)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (25–30 HST)</strong><br>" +
        "• Jarak tanam: 60×50 cm atau 70×60 cm untuk varietas tinggi<br>" +
        "• Pasang mulsa plastik hitam-perak (wajib untuk tomat)<br>" +
        "• Pasang ajir/ lanjaran setinggi 1,5–2 meter<br>" +
        "• Tanam bibit sampai daun kotiledon, padatkan tanah di sekitar akar<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (30–65 HST)</strong><br>" +
        "• Pemupukan dasar: pupuk kandang 5 ton/ha + SP-36 100 kg<br>" +
        "• Pemupukan susulan 1 (15 HST): Urea 50 kg + NPK 150 kg<br>" +
        "• Pemupukan susulan 2 (30 HST): NPK 150 kg + KCl 50 kg<br>" +
        "• Pemupukan susulan 3 (45 HST): NPK 100 kg + KCl 50 kg<br>" +
        "• Pangkas tunas air (wiwil) setiap minggu<br>" +
        "• Ikat batang utama ke ajir dengan tali rafia<br>" +
        "• Semprot kalsium nitrat 1% untuk cegah busuk ujung buah (BER)<br>" +
        "• Hama: kutu kebul (Imidakloprid), ulat grayak (Bt)<br>" +
        "• Penyakit: late blight → semprot Mankozeb tiap 7 hari<br><br>" +
        (t && t > 32 ? "<strong>⚠️ PERINGATAN SUHU TINGGI!</strong> Suhu >32°C menyebabkan bunga rontok & buah kecil. Pasang paranet 50%!<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (65–100 HST)</strong><br>" +
        "• Panen pertama umur 65–75 HST, tiap 3–5 hari<br>" +
        "• Ciri panen: 80% kulit merah/oranye, buah keras<br>" +
        "• Petik dengan gagang buah, jangan ditarik kasar<br>" +
        "• Sortir buah pecah/busuk, jangan dicampur<br>" +
        "• Simpan di suhu ruang 2–3 hari, atau kulkas 10°C tahan 1 minggu<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 30–50 ton per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  KANGKUNG
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan kangkung", "cara menanam kangkung", "budidaya kangkung lengkap", "tanam kangkung dari awal", "kangkung step by step"],
    jawab: function(c) {
      return "<strong>🥬 PANDUAN LENGKAP BUDIDAYA KANGKUNG</strong><br><br>" +
        "<strong>✅ KEUNGGULAN KANGKUNG:</strong> Panen sangat cepat (25–30 hari), cocok untuk pemula!<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & BIBIT (0–3 HST)</strong><br>" +
        "• Olah tanah + buat bedengan lebar 100 cm, tinggi 20 cm<br>" +
        "• Taburkan pupuk kandang 2 ton/ha + Urea 50 kg + TSP 50 kg<br>" +
        "• Rendam benih kangkung dalam air hangat 30 menit<br>" +
        "• Perkecambahan akan muncul setelah 24–48 jam<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (3–7 HST)</strong><br>" +
        "• Sebar benih merata di bedengan, tutup tanah tipis 0,5 cm<br>" +
        "• Jarak antar benih: 10×10 cm atau 15×15 cm<br>" +
        "• Siram dengan spray halus agar benih tidak hanyut<br>" +
        "• 1 hektar membutuhkan ±8–10 kg benih<br><br>" +
        "<strong>📅 FASE 3: PERAWATAN (7–25 HST)</strong><br>" +
        "• Penjarangan saat tanaman tinggi 5 cm (cabut yang terlalu rapat)<br>" +
        "• Pemupukan susulan (10 HST): Urea 50 kg/ha (larutkan air)<br>" +
        "• Pemupukan susulan (20 HST): NPK 100 kg/ha<br>" +
        "• Siram 2x sehari (pagi & sore) — kangkung suka air!<br>" +
        "• Cabut gulma setiap minggu<br>" +
        "• Hama: ulat & belalang (semprot Bt atau piretrin)<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (25–30 HST)</strong><br>" +
        "• Ciri panen: tinggi 25–30 cm, daun lebar segar<br>" +
        "• Panen dengan mencabut seluruh tanaman atau memotong 3 cm di atas tanah<br>" +
        "• Jika dipotong, kangkung akan tumbuh kembali (bisa 3–4 kali panen)<br>" +
        "• Ikat dalam ikatan kecil, rendam pangkal batang dalam air<br>" +
        "• Simpan di kulkas (chiller) tahan 3–5 hari<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 15–25 ton per hektar (per siklus panen)";
    }
  },
  
  // ──────────────────────────────────────────────────────────────────────────
  //  WORTEL
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan wortel", "cara menanam wortel", "budidaya wortel lengkap", "tanam wortel dari awal", "wortel step by step"],
    jawab: function(c) {
      return "<strong>🥕 PANDUAN LENGKAP BUDIDAYA WORTEL</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Wortel cocok di DATARAN TINGGI (>700 mdpl) dengan suhu 16–21°C.<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN (0–14 HST)</strong><br>" +
        "• Olah tanah SEDALAM 40 cm, gemburkan hingga bebas batu/kerikil<br>" +
        "• Tanah berbatu/keras akan membuat umbi bercabang & kerdil<br>" +
        "• Buat bedengan lebar 100 cm, tinggi 30 cm<br>" +
        "• pH ideal: 6,0–7,0 (kapur jika terlalu asam)<br>" +
        "• Taburkan pupuk kandang matang 20 ton/ha + SP-36 100 kg<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (14–21 HST)</strong><br>" +
        "• Buat alur tanam sedalam 1–2 cm dengan jarak 20–25 cm<br>" +
        "• Tabur benih tipis-tipis di alur (campur dengan pasir halus)<br>" +
        "• Tutup dengan tanah tipis, siram lembut<br>" +
        "• 1 hektar membutuhkan ±6–8 kg benih<br>" +
        "• Perkecambahan muncul setelah 10–14 hari<br><br>" +
        "<strong>📅 FASE 3: PERAWATAN (21–90 HST)</strong><br>" +
        "• Penjarangan saat tanaman tinggi 5 cm: jarak antar tanaman 5–7 cm<br>" +
        "• Penjarangan kedua saat tinggi 10 cm: jarak 7–10 cm<br>" +
        "• Pemupukan susulan (30 HST): Urea 100 kg + KCl 50 kg<br>" +
        "• Pemupukan susulan (60 HST): NPK 150 kg<br>" +
        "• Siram rutin (jangan sampai tanah kering) tapi hindari genangan<br>" +
        "• Hama: ulat daun (Bt), nematoda (cacing tanah) → rotasi tanaman<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (90–120 HST)</strong><br>" +
        "• Ciri panen: daun mulai menguning, diameter umbi 2–4 cm<br>" +
        "• Panen saat tanah gembur, cabut hati-hati agar tidak putus<br>" +
        "• Potong daun, sisakan 1–2 cm dari umbi<br>" +
        "• Cuci bersih, keringkan di tempat teduh<br>" +
        "• Simpan di kulkas (chiller) suhu 0–4°C tahan 1–2 bulan<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 20–40 ton per hektar";
    }
  },
    {
    keys: ["panduan bawang putih", "cara menanam bawang putih", "budidaya bawang putih lengkap", "tanam bawang putih dari awal", "bawang putih step by step"],
    jawab: function(c) {
      var t = c ? c.suhu : null;
      return "<strong>🧄 PANDUAN LENGKAP BUDIDAYA BAWANG PUTIH</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Bawang putih cocok di DATARAN TINGGI (700–1.200 mdpl) dengan suhu 15–20°C.<br><br>" +
        (t && t > 25 ? "⚠️ Suhu saat ini " + t + "°C — terlalu panas untuk bawang putih! Hanya varietas tertentu yang bisa tumbuh.<br><br>" : "") +
        "<strong>📅 FASE 1: PERSIAPAN BIBIT & LAHAN (0–14 HST)</strong><br>" +
        "• Gunakan siung besar dari umbi sehat (bukan dari supermarket)<br>" +
        "• Rendam siung dalam air hangat + fungisida 30 menit<br>" +
        "• Olah tanah + buat bedengan lebar 100 cm, tinggi 30 cm<br>" +
        "• pH tanah ideal: 6,0–7,0<br>" +
        "• Tabur pupuk kandang 15 ton/ha + SP-36 100 kg<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (14–21 HST)</strong><br>" +
        "• Jarak tanam: 20×15 cm atau 15×15 cm<br>" +
        "• Kedalaman tanam: 2–3 cm, ujung siung menghadap ke atas<br>" +
        "• Tutup dengan tanah tipis, lalu siram<br>" +
        "• 1 hektar membutuhkan ±500–800 kg bibit siung<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (21–90 HST)</strong><br>" +
        "• Pemupukan susulan 1 (20 HST): Urea 100 kg/ha + KCl 50 kg<br>" +
        "• Pemupukan susulan 2 (40 HST): NPK 150 kg/ha<br>" +
        "• Siram pagi hari, hindari daun basah malam hari<br>" +
        "• Cabut gulma manual setiap minggu (jangan pakai herbisida)<br>" +
        "• Hama: ulat bawang (Bt atau Klorpirifos)<br>" +
        "• Penyakit: busuk leher (Botrytis) → semprot Maneb 80%<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (90–110 HST)</strong><br>" +
        "• Ciri panen: 50–60% daun menguning & rebah<br>" +
        "• Hentikan penyiraman 1 minggu sebelum panen<br>" +
        "• Panen pagi hari saat tanah kering<br>" +
        "• Jemur 3–5 hari di bawah sinar matahari<br>" +
        "• Potong akar & daun, sisakan 2–3 cm<br>" +
        "• Simpan di anyaman bambu tempat teduh & kering<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 8–15 ton umbi basah per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  TERONG
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan terong", "cara menanam terong", "budidaya terong lengkap", "tanam terong dari awal", "terong step by step", "panduan terung", "cara menanam terung"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🍆 PANDUAN LENGKAP BUDIDAYA TERONG</strong><br><br>" +
        "<strong>📅 FASE 1: PERSEMAIAN (0–25 HST)</strong><br>" +
        "• Media semai: cocopeat + kompos + tanah (1:1:1)<br>" +
        "• Rendam benih dalam air hangat 30 menit<br>" +
        "• Tabur benih di tray semai, tutup tipis tanah<br>" +
        "• Letakkan di tempat teduh, suhu 25–30°C<br>" +
        "• Bibit siap pindah: 21–28 hari (4–5 daun, tinggi 10–15 cm)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (25–30 HST)</strong><br>" +
        "• Jarak tanam: 60×60 cm atau 70×70 cm<br>" +
        "• Pasang mulsa plastik hitam-perak (disarankan)<br>" +
        "• Pasang ajir bambu setinggi 80–100 cm<br>" +
        "• Tanam sore hari, siram sampai basah<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (30–70 HST)</strong><br>" +
        "• Pemupukan dasar: pupuk kandang 5 ton/ha + SP-36 100 kg<br>" +
        "• Pemupukan susulan 1 (15 HST): Urea 50 kg + NPK 150 kg<br>" +
        "• Pemupukan susulan 2 (30 HST): NPK 150 kg + KCl 50 kg<br>" +
        "• Pemupukan susulan 3 (50 HST): NPK 100 kg<br>" +
        "• Pangkas tunas air & daun bawah setiap minggu<br>" +
        "• Hama: kutu kebul (Imidakloprid), tungau (Abanektin)<br>" +
        "• Penyakit: layu bakteri → cabut & bakar<br><br>" +
        (h ? "<strong>⚠️ PERINGATAN HUJAN!</strong> Kelembapan tinggi meningkatkan risiko layu bakteri! Kurangi penyiraman & buka drainase.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (70–120 HST)</strong><br>" +
        "• Panen pertama umur 65–80 HST, tiap 5–7 hari<br>" +
        "• Ciri panen: buah mengkilap, warna ungu merata, ukuran maksimal<br>" +
        "• Jangan panen terlalu tua → biji keras & pahit<br>" +
        "• Petik dengan gagang buah 1–2 cm, gunakan gunting<br>" +
        "• Simpan di kulkas chiller tahan 5–7 hari<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 25–40 ton per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  MENTIMUN / TIMUN
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan mentimun", "cara menanam mentimun", "budidaya mentimun lengkap", "tanam timun dari awal", "timun step by step", "panduan timun"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🥒 PANDUAN LENGKAP BUDIDAYA MENTIMUN</strong><br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & BIBIT (0–7 HST)</strong><br>" +
        "• Olah tanah + buat bedengan lebar 100 cm, tinggi 20–30 cm<br>" +
        "• pH tanah ideal: 6,0–7,0<br>" +
        "• Tabur pupuk kandang 5 ton/ha + SP-36 100 kg<br>" +
        "• Rendam benih dalam air hangat 2 jam, lalu peram di kain basah 24 jam<br>" +
        "• Perkecambahan akan muncul setelah 2–3 hari<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (7–10 HST)</strong><br>" +
        "• Jarak tanam: 60×40 cm atau 50×50 cm<br>" +
        "• Pasang lanjaran/tali para-para untuk rambatan<br>" +
        "• Tanam 2–3 biji per lubang, setelah tumbuh sisakan 1 terbaik<br>" +
        "• 1 hektar membutuhkan ±2–3 kg benih<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (10–35 HST)</strong><br>" +
        "• Pemupukan susulan 1 (10 HST): Urea 50 kg + NPK 100 kg<br>" +
        "• Pemupukan susulan 2 (25 HST): NPK 150 kg + KCl 50 kg<br>" +
        "• Siram pagi & sore (timun butuh air konsisten)<br>" +
        "• Pangkas cabang liar & daun menguning<br>" +
        "• Hama: kumbang daun (Karbofuran), kutu daun (Imidakloprid)<br>" +
        "• Penyakit: embun tepung → semprot belerang<br><br>" +
        (h ? "<strong>⚠️ PERINGATAN HUJAN!</strong> Kelembapan tinggi menyebabkan embun tepung & busuk buah! Semprot fungisida preventif.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (35–60 HST)</strong><br>" +
        "• Panen pertama umur 35–40 HST, tiap 2–3 hari<br>" +
        "• Ciri panen: buah masih hijau, duri belum keras, panjang 15–20 cm<br>" +
        "• Petik pagi hari, potong gagang 1 cm dari buah<br>" +
        "• Jangan biarkan buah terlalu tua → biji keras & pahit<br>" +
        "• Simpan di kulkas chiller tahan 5–7 hari<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 20–40 ton per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  BAYAM
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan bayam", "cara menanam bayam", "budidaya bayam lengkap", "tanam bayam dari awal", "bayam step by step"],
    jawab: function(c) {
      return "<strong>🌿 PANDUAN LENGKAP BUDIDAYA BAYAM</strong><br><br>" +
        "<strong>✅ KEUNGGULAN BAYAM:</strong> Panen super cepat (20–25 hari), cocok untuk pemula & lahan sempit!<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN (0–3 HST)</strong><br>" +
        "• Olah tanah + buat bedengan lebar 80–100 cm, tinggi 20 cm<br>" +
        "• pH tanah ideal: 6,0–7,0<br>" +
        "• Tabur pupuk kandang 2 ton/ha + Urea 50 kg<br>" +
        "• Gemburkan tanah hingga halus (bayam benih kecil)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (3–5 HST)</strong><br>" +
        "• Sebar benih merata di bedengan (jangan terlalu rapat)<br>" +
        "• Tutup tanah tipis 0,5 cm, tekan perlahan<br>" +
        "• Siram dengan spray halus agar benih tidak hanyut<br>" +
        "• 1 hektar membutuhkan ±8–10 kg benih<br>" +
        "• Perkecambahan muncul setelah 3–5 hari<br><br>" +
        "<strong>📅 FASE 3: PERAWATAN (5–20 HST)</strong><br>" +
        "• Penjarangan saat tinggi 5 cm: jarak antar tanaman 5–7 cm<br>" +
        "• Pemupukan susulan (10 HST): Urea 50 kg/ha (larutkan air)<br>" +
        "• Siram pagi & sore (jangan sampai layu)<br>" +
        "• Cabut gulma setiap minggu<br>" +
        "• Hama: ulat & belalang (semprot Bt atau piretrin)<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (20–30 HST)</strong><br>" +
        "• Ciri panen: tinggi 20–25 cm, daun lebar segar<br>" +
        "• Panen dengan mencabut seluruh tanaman atau memotong 2 cm di atas tanah<br>" +
        "• Jika dipotong, bayam akan tumbuh kembali (bisa 2–3 kali panen)<br>" +
        "• Ikat dalam ikatan kecil, cuci bersih sebelum disimpan<br>" +
        "• Simpan di kulkas chiller tahan 2–3 hari<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 10–15 ton per hektar (per siklus panen)";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  CABAI RAWIT
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan cabai rawit", "cara menanam cabai rawit", "budidaya cabai rawit lengkap", "tanam cabai rawit dari awal", "cabe rawit step by step", "cabai kecil", "cabe setan"],
    jawab: function(c) {
      var hujan = c ? c.hujan : false;
      var lm = c ? c.kelembapan : 75;
      return "<strong>🌶️🔥 PANDUAN LENGKAP BUDIDAYA CABAI RAWIT</strong><br><br>" +
        "<strong>⚠️ KHUSUS CABAI RAWIT:</strong> Lebih tahan panas dibanding cabai besar, tapi tetap butuh perawatan intensif.<br><br>" +
        "<strong>📅 FASE 1: PERSEMAIAN (0–25 HST)</strong><br>" +
        "• Media semai: cocopeat + kompos + tanah (1:1:1)<br>" +
        "• Rendam benih dalam air hangat + POC 2 jam<br>" +
        "• Tabur 2–3 benih per lubang tray semai<br>" +
        "• Letakkan di tempat teduh dengan naungan paranet 50%<br>" +
        "• Bibit siap pindah: 21–28 hari (4–5 daun, tinggi 10–12 cm)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (25–30 HST)</strong><br>" +
        "• Jarak tanam: 50×50 cm atau 60×50 cm (lebih rapat dari cabai besar)<br>" +
        "• Pasang mulsa plastik hitam-perak WAJIB<br>" +
        "• Pasang ajir bambu setinggi 60–80 cm<br>" +
        "• Tanam sore hari, siram sampai basah<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (30–65 HST)</strong><br>" +
        "• Pemupukan dasar: pupuk kandang 5 ton/ha + SP-36 100 kg<br>" +
        "• Pemupukan susulan 1 (10 HST): NPK 100 kg + Urea 50 kg<br>" +
        "• Pemupukan susulan 2 (25 HST): NPK 150 kg + KCl 50 kg<br>" +
        "• Pemupukan susulan 3 (40 HST): NPK 100 kg + ZA 50 kg<br>" +
        "• Pangkas pucuk saat tinggi 20 cm untuk merangsang cabang<br>" +
        "• Siram pagi & sore saat kemarau<br>" +
        "• Hama utama: thrips (Abanektin), kutu kebul (Imidakloprid)<br>" +
        "• Penyakit: antraknosa sangat rentan → semprot Mankozeb tiap 7 hari<br><br>" +
        ((hujan || lm > 85) ? "<strong>⚠️ PERINGATAN KELEMBAPAN TINGGI!</strong> Cabai rawit sangat rentan antraknosa (buah bercak hitam)! Panen lebih cepat & semprot fungisida.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (65–120 HST)</strong><br>" +
        "• Panen pertama umur 65–75 HST, selanjutnya tiap 4–6 hari<br>" +
        "• Ciri panen: warna merah/oren merata 90% (jika untuk kering biarkan di pohon)<br>" +
        "• Petik dengan gagang buah, hati-hati karena mudah lepas<br>" +
        "• Jemur di terpal 2–3 hari untuk cabai rawit kering<br>" +
        "• Simpan kering dalam toples kedap udara tahan 6–12 bulan<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 10–20 ton segar per hektar (atau 2–4 ton kering)";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  PISANG (PANDUAN LENGKAP)
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan pisang", "cara menanam pisang", "budidaya pisang lengkap", "tanam pisang dari awal", "pisang step by step"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🍌 PANDUAN LENGKAP BUDIDAYA PISANG</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Pisang cocok di dataran rendah tropis 0–1.000 mdpl, suhu 27–38°C.<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN BIBIT & LAHAN (0–30 HST)</strong><br>" +
        "• Gunakan bibit dari anakan pisang umur 3–4 bulan (tinggi 1–1,5 m)<br>" +
        "• Potong daun bibit, sisakan 1–2 daun muda<br>" +
        "• Rendam bibit dalam larutan fungisida + insektisida 30 menit<br>" +
        "• Buat lubang tanam 50×50×50 cm, jarak 3×3 m<br>" +
        "• Isi lubang dengan pupuk kandang 10 kg + SP-36 100 g + KCl 50 g<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN & PERAWATAN AWAL (30–180 HST)</strong><br>" +
        "• Tanam bibit tegak lurus, padatkan tanah di sekitar akar<br>" +
        "• Siram 2x sehari selama 1 bulan pertama<br>" +
        "• Pemupukan susulan (3, 6, 9 bulan): NPK 200 g + KCl 100 g per pohon<br>" +
        "• Bersihkan gulma & anakan berlebih (sisakan 1 anakan terbaik)<br>" +
        "• Hama: kumbang batang (suntik Monocrotophos ke batang)<br>" +
        "• PENYAKIT PALING BERBAHAYA: layu Panama → cabut & bakar<br><br>" +
        (h ? "<strong>⚠️ PERINGATAN HUJAN!</strong> Genangan menyebabkan busuk akar & Panama disease! Buat saluran drainase di sekitar pohon.<br><br>" : "") +
        "<strong>📅 FASE 3: PEMBUNGAAN & PEMBUAHAN (180–270 HST)</strong><br>" +
        "• Jantung pisang muncul setelah 6–9 bulan<br>" +
        "• Setelah jantung membentuk buah, potong ujung jantung 1–2 sisir terakhir<br>" +
        "• Tutup tandan buah dengan karung goni/sungkup plastik biru<br>" +
        "• Bersihkan getah dari buah agar tidak lengket hitam<br>" +
        "• Pupuk kalium tinggi (KCl 150 g/pohon) saat buah mulai membesar<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (270–365 HST)</strong><br>" +
        "• Ciri panen: buah masih hijau tapi sudut sisir mulai tumpul (umur 90–120 hari setelah jantung)<br>" +
        "• Panen dengan parang tajam, potong tangkai 10 cm dari tandan<br>" +
        "• Segera rendam dalam larutan fungisida untuk cegah antraknosa<br>" +
        "• Pematangan buatan: simpan di ruang tertutup dengan asap karbit<br>" +
        "• Panen berikutnya dari anakan akan muncul 9–12 bulan lagi<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 20–40 kg per tandan (varietas unggul)";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  PEPAYA (PANDUAN LENGKAP)
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan pepaya", "cara menanam pepaya", "budidaya pepaya lengkap", "tanam pepaya dari awal", "pepaya step by step", "betik"],
    jawab: function(c) {
      return "<strong>🍈 PANDUAN LENGKAP BUDIDAYA PEPAYA</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Pepaya cocok di dataran rendah 0–700 mdpl, tidak tahan genangan!<br><br>" +
        "<strong>📅 FASE 1: PERSEMAIAN (0–30 HST)</strong><br>" +
        "• Rendam benih dalam air hangat + POC 2 jam<br>" +
        "• Semai di polybag kecil (10×15 cm) media cocopeat + kompos<br>" +
        "• Tutup dengan tanah tipis 0,5 cm, siram lembut<br>" +
        "• Letakkan di tempat teduh dengan naungan 50%<br>" +
        "• Bibit siap pindah: 25–35 hari (tinggi 15–20 cm, 3–4 daun)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (30–35 HST)</strong><br>" +
        "• Buat lubang tanam 40×40×40 cm, jarak 2,5×2 m atau 2×2,5 m<br>" +
        "• Isi lubang dengan pupuk kandang 5 kg + SP-36 100 g<br>" +
        "• Tanam bibit bersama polybag robek, hati-hati jangan merusak akar<br>" +
        "• Siram sampai basah, beri naungan dari pelepah pisang 1 minggu<br><br>" +
        "<strong>📅 FASE 3: PERAWATAN (35–180 HST)</strong><br>" +
        "• Pemupukan susulan 1 (1 bulan): Urea 50 g + NPK 50 g per pohon<br>" +
        "• Pemupukan susulan 2 (3 bulan): NPK 100 g + KCl 50 g per pohon<br>" +
        "• Pemupukan susulan 3 (6 bulan): NPK 150 g + KCl 75 g per pohon<br>" +
        "• Siram setiap hari saat musim kemarau<br>" +
        "• Hama: kutu kebul (Imidakloprid), tungau (Abanektin)<br>" +
        "• PENYAKIT: virus ringspot (daun mosaik) → tidak ada obat, cabut & bakar<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (180–365 HST)</strong><br>" +
        "• Panen pertama umur 7–10 bulan (tergantung varietas)<br>" +
        "• Ciri panen untuk konsumsi: 25–50% kulit menguning<br>" +
        "• Ciri panen untuk industri: kulit masih hijau dengan getah encer<br>" +
        "• Panen dengan pisau tajam, sisakan tangkai 2–3 cm<br>" +
        "• Pematangan: simpan di suhu ruang 2–4 hari<br>" +
        "• Simpan di kulkas hanya jika sudah matang (tahan 5–7 hari)<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 30–50 kg per pohon per tahun (varietas unggul)";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  KEDELAI (PANDUAN LENGKAP)
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan kedelai", "cara menanam kedelai", "budidaya kedelai lengkap", "tanam kedelai dari awal", "kedelai step by step", "kacang kedelai panduan"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🫘 PANDUAN LENGKAP BUDIDAYA KEDELAI</strong><br><br>" +
        "<strong>✅ KEUNGGULAN KEDELAI:</strong> Siklus pendek (80–100 hari), bisa rotasi dengan padi.<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & BIBIT (0–7 HST)</strong><br>" +
        "• Olah tanah 2–3 kali, buat bedengan lebar 100–120 cm<br>" +
        "• pH tanah ideal: 5,8–7,0 (kapur jika terlalu asam)<br>" +
        "• Tabur pupuk kandang 2 ton/ha + SP-36 100 kg<br>" +
        "• Rendam benih dalam larutan Rhizobium (inokulasi bakteri pengikat N)<br>" +
        "• Benih siap tanam setelah dikering anginkan 30 menit<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (7–10 HST)</strong><br>" +
        "• Jarak tanam: 40×15 cm (2–3 biji per lubang) atau 40×10 cm (1 biji)<br>" +
        "• Kedalaman tanam: 2–3 cm<br>" +
        "• Tanam saat awal musim kemarau atau akhir musim hujan<br>" +
        "• 1 hektar membutuhkan ±40–60 kg benih<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (10–80 HST)</strong><br>" +
        "• Pemupukan susulan (20 HST): Urea 50 kg + KCl 50 kg (opsional jika tanah subur)<br>" +
        "• Inokulasi Rhizobium sudah cukup untuk pupuk N<br>" +
        "• Penyiangan saat 15 & 30 HST<br>" +
        "• Pembumbunan ringan saat 30 HST untuk perkuat akar<br>" +
        "• Hama: ulat grayak (Bt), penggerek polong (Klorpirifos)<br>" +
        "• Penyakit: karat daun & busuk akar → cabut & bakar<br><br>" +
        (h ? "<strong>⚠️ PERINGATAN HUJAN!</strong> Kedelai sangat sensitif genangan! Buat saluran drainase yang baik.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (80–100 HST)</strong><br>" +
        "• Ciri panen: 90–95% polong menguning kecokelatan, daun rontok<br>" +
        "• Panen pagi hari saat embun hilang<br>" +
        "• Cabut seluruh tanaman, jemur 3–5 hari di terpal<br>" +
        "• Perontokan dengan digebuk atau mesin perontok<br>" +
        "• Kadar air biji ideal 12–14% untuk simpan<br>" +
        "• Simpan dalam karung goni di tempat kering & teduh<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 1,5–2,5 ton biji kering per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  KACANG TANAH (PANDUAN LENGKAP)
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan kacang tanah", "cara menanam kacang tanah", "budidaya kacang tanah lengkap", "tanam kacang tanah dari awal", "kacang tanah step by step"],
    jawab: function(c) {
      var h = c ? c.hujan : false;
      return "<strong>🥜 PANDUAN LENGKAP BUDIDAYA KACANG TANAH</strong><br><br>" +
        "<strong>✅ KEUNGGULAN KACANG TANAH:</strong> Tahan kering, cocok lahan kering & rotasi padi.<br><br>" +
        "<strong>📅 FASE 1: PERSIAPAN LAHAN & BIBIT (0–7 HST)</strong><br>" +
        "• Olah tanah GEMBUR sedalam 20–30 cm<br>" +
        "• Buat bedengan lebar 100–120 cm, tinggi 20 cm<br>" +
        "• pH tanah ideal: 6,0–6,5<br>" +
        "• Tabur pupuk kandang 5 ton/ha + SP-36 100 kg<br>" +
        "• Pilih biji kacang tanah utuh, rendam air 2 jam sebelum tanam<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (7–10 HST)</strong><br>" +
        "• Jarak tanam: 40×15 cm atau 40×20 cm<br>" +
        "• Kedalaman tanam: 3–5 cm<br>" +
        "• Tanam 1–2 biji per lubang<br>" +
        "• 1 hektar membutuhkan ±80–100 kg biji<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (10–90 HST)</strong><br>" +
        "• Pemupukan susulan (20 HST): Urea 50 kg + KCl 50 kg<br>" +
        "• Penyiangan saat 15, 30, 45 HST<br>" +
        "• Pembumbunan saat 25 HST & 40 HST<br>" +
        "• Siram hanya saat tanah kering (kacang tanah tahan kering)<br>" +
        "• Hama: ulat grayak (Bt), thrips (Abanektin)<br>" +
        "• Penyakit: bercak daun & karat → semprot Mankozeb<br><br>" +
        (h ? "<strong>⚠️ PERINGATAN HUJAN!</strong> Lahan becek menyebabkan polong busuk & aflatoksin! Tinggikan bedengan & buka drainase.<br><br>" : "") +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (90–110 HST)</strong><br>" +
        "• Ciri panen: daun menguning & rontok, polong keras & bergaris<br>" +
        "• Hentikan penyiraman 1 minggu sebelum panen<br>" +
        "• Panen cabut seluruh tanaman saat tanah gembur<br>" +
        "• Jemur 3–5 hari hingga kadar air <10%<br>" +
        "• Simpan dalam karung goni di tempat kering<br>" +
        "• JANGAN simpan biji pecah → rentan aflatoksin<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 1–2 ton polong kering per hektar";
    }
  },

  // ──────────────────────────────────────────────────────────────────────────
  //  KUBIS
  // ──────────────────────────────────────────────────────────────────────────
  {
    keys: ["panduan kubis", "cara menanam kubis", "budidaya kubis lengkap", "tanam kubis dari awal", "kubis step by step", "panduan kol", "cara menanam kol"],
    jawab: function(c) {
      return "<strong>🥬 PANDUAN LENGKAP BUDIDAYA KUBIS / KOL</strong><br><br>" +
        "<strong>⚠️ SYARAT UTAMA:</strong> Kubis cocok di DATARAN TINGGI (>800 mdpl) dengan suhu 15–25°C.<br><br>" +
        "<strong>📅 FASE 1: PERSEMAIAN (0–30 HST)</strong><br>" +
        "• Media semai: cocopeat + kompos + tanah (1:1:1)<br>" +
        "• Tabur benih di tray semai, tutup tipis tanah<br>" +
        "• Letakkan di tempat teduh dengan naungan 50%<br>" +
        "• Siram pagi hari dengan spray halus<br>" +
        "• Bibit siap pindah: 28–30 hari (4–5 daun)<br><br>" +
        "<strong>📅 FASE 2: PENANAMAN (30–35 HST)</strong><br>" +
        "• Jarak tanam: 60×50 cm atau 50×50 cm<br>" +
        "• Tanam sore hari, siram sampai basah<br>" +
        "• Beri naungan 50% selama 5–7 hari setelah tanam<br><br>" +
        "<strong>📅 FASE 3: PEMUPUKAN & PERAWATAN (35–80 HST)</strong><br>" +
        "• Pemupukan dasar: pupuk kandang 10 ton/ha + SP-36 100 kg<br>" +
        "• Pemupukan susulan 1 (15 HST): Urea 75 kg + NPK 100 kg<br>" +
        "• Pemupukan susulan 2 (30 HST): Urea 75 kg + NPK 100 kg<br>" +
        "• Pemupukan susulan 3 (45 HST): NPK 100 kg<br>" +
        "• Siram rutin pagi hari, hindari daun basah malam hari<br>" +
        "• Hama utama: ulat Plutella (Bt atau Klorpirifos)<br>" +
        "• Penyakit: busuk hitam (blackrot) → cabut & bakar<br><br>" +
        "<strong>📅 FASE 4: PANEN & PASCAPANEN (80–100 HST)</strong><br>" +
        "• Ciri panen: kepala kubis padat, diameter 15–25 cm<br>" +
        "• Panen dengan pisau tajam, potong batang di bawah kepala<br>" +
        "• Buang daun tua/layu yang menempel<br>" +
        "• Simpan di tempat dingin & lembap, jangan terkena sinar langsung<br>" +
        "• Di kulkas chiller bisa tahan 1–2 minggu<br><br>" +
        "<strong>📊 ESTIMASI HASIL:</strong> 20–40 ton per hektar";
    }
  },
   {
    keys: ["cara menanam", "bagaimana cara menanam", "panduan menanam", "budidaya", "menanam", "tanam", "cara tanam", "panduan tanam", "petunjuk menanam", "step by step menanam", "langkah menanam", "tutorial tanam", "menanam tanaman itu", "cara menanam tanaman", "bagaimana menanam"],
    jawab: function(c) {
      // Cek apakah user menyebut tanaman tertentu setelah kata "cara menanam"
      var q = window.lastUserQuery || "";
      var tanamanTerdeteksi = "";
      
      var daftarTanaman = [
        "padi", "jagung", "kedelai", "kacang tanah", "kacang hijau", "singkong",
        "cabai", "cabe", "tomat", "bawang merah", "bawang putih", "kangkung", "bayam", 
        "wortel", "kubis", "kol", "brokoli", "terong", "timun", "mentimun", "kentang",
        "pisang", "pepaya", "semangka", "melon", "kelapa sawit", "kopi", "kakao", "tebu"
      ];
      
      for (var i = 0; i < daftarTanaman.length; i++) {
        if (q.includes(daftarTanaman[i])) {
          tanamanTerdeteksi = daftarTanaman[i];
          break;
        }
      }
      
      if (tanamanTerdeteksi) {
        return "<strong>🌱 Panduan Menanam " + tanamanTerdeteksi.charAt(0).toUpperCase() + tanamanTerdeteksi.slice(1) + "</strong><br><br>" +
          "Untuk panduan lengkap budidaya <strong>" + tanamanTerdeteksi + "</strong>, silakan tanyakan secara spesifik:<br><br>" +
          "• <em>\"" + tanamanTerdeteksi + " syarat tumbuh\"</em><br>" +
          "• <em>\"" + tanamanTerdeteksi + " hama dan penyakit\"</em><br>" +
          "• <em>\"" + tanamanTerdeteksi + " pemupukan\"</em><br>" +
          "• <em>\"" + tanamanTerdeteksi + " panen\"</em><br><br>" +
          "Atau ketik langsung: <strong>\"" + tanamanTerdeteksi + " panduan lengkap\"</strong>";
      }
      
      return "<strong>🌱 Panduan Umum Menanam Tanaman</strong><br><br>" +
        "<strong>📋 Langkah dasar budidaya tanaman:</strong><br>" +
        "1. <strong>Persiapan lahan</strong> — bersihkan gulma, cangkul/gemburkan tanah<br>" +
        "2. <strong>Pemilihan bibit</strong> — gunakan benih bersertifikat & varietas unggul<br>" +
        "3. <strong>Penanaman</strong> — perhatikan jarak tanam & kedalaman sesuai tanaman<br>" +
        "4. <strong>Pemupukan dasar</strong> — pupuk kandang + NPK saat tanam<br>" +
        "5. <strong>Penyiraman</strong> — rutin pagi/sore, jangan sampai tergenang<br>" +
        "6. <strong>Penyiangan</strong> — cabut gulma setiap 2 minggu<br>" +
        "7. <strong>Pengendalian hama</strong> — pantau rutin, semprot jika perlu<br>" +
        "8. <strong>Panen</strong> — sesuaikan dengan umur panen tanaman<br><br>" +
        "<strong>💡 Tips:</strong> Agar saya bisa kasih panduan spesifik, sebutkan nama tanamannya!<br>" +
        "Contoh: <em>\"cara menanam cabai\"</em>, <em>\"budidaya padi\"</em>, <em>\"panduan menanam jagung\"</em>";
    }
  },
    {
    keys: ["menyimpan nyawa", "simpan nyawa", "nyawa", "menyimpan bawang", "simpan bawang", "bawang simpan", "cara simpan bawang", "bawang merah simpan", "bawang putih simpan", "menyimpan bawang merah", "menyimpan bawang putih", "awetkan bawang", "bawang tahan lama", "bawang tidak busuk"],
    jawab: function(c) {
      var lm = c ? c.kelembapan : null;
      return "<strong>🧅 Panduan Menyimpan Bawang Merah & Bawang Putih</strong><br><br>" +
        ((lm && lm > 80) ? "<strong>⚠️ Cuaca lembap " + lm + "%!</strong> Bawang sangat mudah busuk. Ikuti panduan berikut:<br><br>" : "") +
        "<strong>✅ Sebelum disimpan (Curing/Pengeringan):</strong><br>" +
        "• Jemur bawang di bawah sinar matahari 2–3 hari<br>" +
        "• Balik tiap 4 jam agar merata<br>" +
        "• Potong daun, sisakan 2–3 cm dari umbi<br>" +
        "• Sortir umbi yang luka/memar → jual lebih cepat<br><br>" +
        "<strong>📦 Cara menyimpan bawang agar tahan 2–3 bulan:</strong><br>" +
        "• Gunakan keranjang bambu/anyaman (sirkulasi udara)<br>" +
        "• JANGAN pakai plastik tertutup! Bawang akan busuk/berair<br>" +
        "• Letakkan di ruang kering, teduh, tidak terkena sinar langsung<br>" +
        "• Suhu ideal: 25–30°C dengan kelembapan 60–70%<br>" +
        "• Taburi kapur/zeolit di dasar wadah untuk serap uap air<br>" +
        "• Jangan simpan bersama kentang atau wortel<br><br>" +
        "<strong>⚠️ Ciri bawang mulai busuk:</strong><br>" +
        "• Kulit lembap/berair, berubah warna menjadi cokelat tua<br>" +
        "• Lunak saat ditekan, bau tidak sedap<br>" +
        "• Ada lalat kecil (lalat buah) di sekitar bawang<br>" +
        "• Segera pisahkan yang busuk agar tidak menular!<br><br>" +
        "<strong>⚡ Alternatif simpan di kulkas (chiller):</strong><br>" +
        "• Masukkan dalam plastik berlubang, simpan di rak sayur<br>" +
        "• Tahan 1–2 bulan, tapi rasa sedikit berubah<br>" +
        "• Jangan simpan di freezer → bawang akan hancur saat dicairkan";
    }
  },
  {
    keys: ["simpan nanas", "menyimpan nanas", "nanas awet", "nanas simpan", "nanas tidak busuk", "awetkan nanas"],
    jawab: function(c) {
      return "<strong>🍍 Panduan Menyimpan Nanas</strong><br><br>" +
        "<strong>✅ Nanas utuh (belum dikupas):</strong><br>" +
        "• Simpan di suhu ruang 2–3 hari (jangan di kulkas)<br>" +
        "• Letakkan terbalik (daun di bawah) agar manis merata<br>" +
        "• Jauhkan dari buah lain yang sudah matang<br><br>" +
        "<strong>❄️ Nanas kupas (sudah dipotong):</strong><br>" +
        "• Masukkan wadah kedap udara, simpan di kulkas<br>" +
        "• Tahan 3–5 hari, jangan lebih karena akan fermentasi<br>" +
        "• Bisa juga dibekukan di freezer untuk smoothie (tahan 3 bulan)<br><br>" +
        "<strong>⚠️ Tanda nanas busuk:</strong><br>" +
        "• Mata nanas menghitam, mengeluarkan air<br>" +
        "• Bau seperti ragi/tape (fermentasi)<br>" +
        "• Daging buah lembek & berair<br><br>" +
        "<strong>💡 Tips memilih nanas yang tahan lama:</strong> Pilih yang mahkota daunnya masih hijau segar, kulit tidak terlalu kuning, dan berat padat.";
    }
  },
  
  // ══════════════════════════════════════════════════
  //  RESPON UNTUK "bagaimana cara menanam tanaman itu" (referensi dari rekomendasi)
  // ══════════════════════════════════════════════════
  {
    keys: ["tanaman itu", "tanaman itu bagaimana", "cara tanam itu", "menanam tanaman itu", "panduan tanaman itu"],
    jawab: function(c) {
      var suhu = c ? c.suhu : null;
      var rekomendasi = [];
      
      // Rekomendasi berdasarkan suhu (mirip dengan fungsi rekomendasi)
      if (suhu && suhu < 22) {
        rekomendasi = ["Brokoli", "Wortel", "Kentang", "Kubis"];
      } else if (suhu && suhu > 32) {
        rekomendasi = ["Singkong", "Kangkung", "Pisang", "Kacang hijau"];
      } else if (suhu && suhu >= 24 && suhu <= 32) {
        rekomendasi = ["Padi", "Jagung", "Cabai", "Bawang merah"];
      } else {
        rekomendasi = ["Jagung", "Singkong", "Kangkung", "Kacang tanah"];
      }
      
      var listTanaman = "";
      for (var i = 0; i < rekomendasi.length; i++) {
        listTanaman += "• <strong>" + rekomendasi[i] + "</strong> → ketik: <em>\"" + rekomendasi[i].toLowerCase() + " panduan lengkap\"</em><br>";
      }
      
      return "<strong>🌱 Panduan Menanam Tanaman yang Direkomendasikan</strong><br><br>" +
        "Berdasarkan kondisi cuaca saat ini, berikut tanaman yang cocok beserta cara mendapat panduannya:<br><br>" +
        listTanaman +
        "<br><strong>💡 Contoh pertanyaan yang bisa Anda tanyakan:</strong><br>" +
        "• <em>\"cara menanam brokoli yang benar\"</em><br>" +
        "• <em>\"panduan budidaya wortel di dataran rendah\"</em><br>" +
        "• <em>\"kentang syarat tumbuh dan cara tanam\"</em><br>" +
        "• <em>\"kubis dari semai sampai panen\"</em><br><br>" +
        "Atau langsung tanyakan spesifik nama tanamannya! 🌾";
    }
  }
];

// ── Cari jawaban manual berdasarkan keyword ──────────────────────
function getManualReply(text) {
  var q = text.toLowerCase()
    .replace(/[?!.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Ambil data cuaca jika tersedia - prioritaskan real-time Open-Meteo
  var cuacaCtx = null;
  if (currentWeatherData) {
    var hari1  = (currentWeatherData.data && currentWeatherData.data[0] && currentWeatherData.data[0].cuaca && currentWeatherData.data[0].cuaca[0]) || [];
    var current = findCurrentWeather(hari1);
    var rt = currentWeatherData._realtime || null;
    var maxW = 0;
    hari1.forEach(function(w){ if((w.ws||0)>maxW) maxW=w.ws||0; });
    cuacaCtx = {
      suhu: rt ? rt.temperature_2m : (current.t != null ? current.t : null),
      kelembapan: rt ? rt.relative_humidity_2m : (current.hu != null ? current.hu : null),
      angin: rt ? rt.wind_speed_10m : maxW,
      hujan: hari1.some(function(w){ return (w.weather||0) >= 60; }),
      desc: rt ? wmoToDesc(rt.weather_code) : (current.weather_desc || ""),
      kodeArea: currentAreaCode || ""
    };
  }

  // Cari match keyword — prioritaskan yang paling spesifik (lebih banyak kata)
  var bestMatch = null;
  var bestScore = 0;
  for (var i = 0; i < MANUAL_RESPONSES.length; i++) {
    var resp = MANUAL_RESPONSES[i];
    for (var j = 0; j < resp.keys.length; j++) {
      if (q.includes(resp.keys[j])) {
        var score = resp.keys[j].length; // keyword lebih panjang = lebih spesifik
        if (score > bestScore) {
          bestScore = score;
          bestMatch = resp;
        }
      }
    }
  }
  if (bestMatch) return bestMatch.jawab(cuacaCtx);

  // Default fallback dengan daftar lengkap
  return "🤔 Saya belum punya jawaban spesifik untuk pertanyaan itu.<br><br>" +
    "<strong>Coba tanyakan tentang:</strong><br>" +
    "• <strong>Tanaman pangan:</strong> padi, jagung, kedelai, singkong, kacang<br>" +
    "• <strong>Sayuran:</strong> cabai, tomat, bawang merah, kangkung, wortel, kubis<br>" +
    "• <strong>Buah:</strong> pisang, pepaya, semangka, melon<br>" +
    "• <strong>Perkebunan:</strong> sawit, kopi, kakao, tebu<br>" +
    "• <strong>Cuaca:</strong> hujan lebat, kemarau, panas, angin kencang, dingin<br>" +
    "• <strong>Teknis:</strong> pupuk, hama, penyakit, irigasi, mulsa, rotasi, panen<br>" +
    "• <strong>Umum:</strong> rekomendasi tanaman, musim tanam, pertanian organik";
}

function sendMessage() {
  if (isLoading) return;
  const input = document.getElementById("user-input");
  const text  = input.value.trim();
  if (!text) return;

  input.value = "";
  isLoading = true;
  document.getElementById("send-btn").disabled = true;
  setStatus("Menganalisis...", "#FAC775");

  addUserMessage(text);
  const loadDiv = addLoadingMsg();

  // Simulasi delay sebentar agar terasa natural
  setTimeout(function() {
    loadDiv.remove();
    var reply = getManualReply(text);
    addBotMessage(reply);
    setStatus(currentWeatherData ? "Data BMKG aktif ✓" : "Siap", "#97C459");
    isLoading = false;
    document.getElementById("send-btn").disabled = false;
  }, 600);
}

// ── Format markdown sederhana ke HTML ───────────────────────────
function formatReply(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/^• (.+)$/gm, "• $1")
    .replace(/^- (.+)$/gm,  "• $1")
    .replace(/\n\n/g, "<br><br>")
    .replace(/\n/g, "<br>");
}

// ── Escape HTML ──────────────────────────────────────────────────
function esc(s) {
  var d = document.createElement("div");
  d.appendChild(document.createTextNode(String(s)));
  return d.innerHTML;
}
