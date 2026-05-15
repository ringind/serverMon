/************************************************
 CONFIG
************************************************/
let BOT_TOKEN = "BOT_TOKEN";
let CHAT_ID = "123456789";

let HOSTS = [
  {
    name: "Openmediavault",
    ip: "192.168.178.78",
    port: 80,
    powercycle: true
  }
];

let CHECK_INTERVAL = 60000; // Prüfintervall (in ms) -> 60s
let FAIL_LIMIT = 4; // Anzahl Fehlversuche bis OFFLINE-Status

let POWEROFF_TIME = 15000; // Dauer, die der Plug stromlos bleibt (in ms)
let POWERCYCLE_COOLDOWN = 1800; // Cooldown in SEKUNDEN! (1800s = 30 Min)

let ENABLE_AUTO_REBOOT = false; // Shelly Reboot bei Watchdog-Alarm

/************************************************
 STATUS
************************************************/
let state = {};
let lastLoopUptime = 0;

for (let i = 0; i < HOSTS.length; i++) {
  state[HOSTS[i].name] = {
    failCount: 0,
    offline: false,
    lastPowerCycleUptime: 0
  };
}

/************************************************
 HELPERS
************************************************/
function log(msg) {
  print(msg);
}

function urlEncode(str) {
  let encoded = "";
  for (let i = 0; i < str.length; i++) {
    let charCode = str.charCodeAt(i);
    // Allow alphanumeric characters, hyphen, underscore, dot, tilde
    if (
      (charCode >= 48 && charCode <= 57) || // 0-9
      (charCode >= 65 && charCode <= 90) || // A-Z
      (charCode >= 97 && charCode <= 122) || // a-z
      charCode === 45 || charCode === 95 || // - _
      charCode === 46 || charCode === 126    // . ~
    ) {
      encoded += str.charAt(i);
    } else {
      // Encode all other characters in %HH format
      let hex = charCode.toString(16).toUpperCase();
      if (hex.length < 2) hex = "0" + hex;
      encoded += "%" + hex;
    }
  }
  return encoded;
}

/************************************************
 TELEGRAM 
************************************************/
function telegram(msg) {
  let encodedMsg = urlEncode(msg);
  let url = "https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage?chat_id=" + CHAT_ID + "&text=" + encodedMsg;

  Shelly.call(
    "HTTP.GET",
    { url: url, timeout: 1 }, // Timeout auch bei HTTPS wichtig
    function (result, ec, em) {
      if (ec !== 0) {
        print("Telegram error: " + em); // Bewusst print statt log, um Endlosschleifen zu verhindern
      }
    }
  );
}

/************************************************
 INTERNET CHECK
************************************************/
function internetOk(callback) {
  Shelly.call(
    "HTTP.GET",
    {
      url: "http://clients3.google.com/generate_204",
      timeout: 5
    },
    function (result, ec, em, cb) { // cb kommt aus userdata
      cb(ec === 0);
    },
    callback // WICHTIG: Callback über userdata (Parameter 4) übergeben!
  );
}

/************************************************
 POWER CYCLE
************************************************/
function powerCycle(host) {
  let s = state[host.name];
  let currentUptime = Shelly.getComponentStatus("sys").uptime;

  if (currentUptime - s.lastPowerCycleUptime < POWERCYCLE_COOLDOWN) {
    log(host.name + " Cooldown active");
    return;
  }

  s.lastPowerCycleUptime = currentUptime;

  telegram("POWER CYCLE: " + host.name);
  log("PowerCycle: " + host.name);
  
  Shelly.call("Switch.Set", { id: 0, on: false }, function () {
    Timer.set(POWEROFF_TIME, false, function () {
      Shelly.call("Switch.Set", { id: 0, on: true });
      telegram("POWER ON again");
      log("Power ON again");
    });
  });
}

/************************************************
 HOST CHECK 
************************************************/
function checkHost(host) {
  Shelly.call(
    "HTTP.GET",
    {
      url: "http://" + host.ip + ":" + host.port,
      timeout: 5
    },
    function (result, ec, em, h) { // h kommt aus userdata, verhindert Closure-Crash!
      let s = state[h.name];

      if (ec === 0) {       
        log(h.name + " OK");        
        if (s.offline) {
          telegram("RECOVERED: " + h.name);
        }
        s.failCount = 0;
        s.offline = false;
      } else {
        s.failCount++;
        log(h.name + " FAIL #" + s.failCount);

        if (s.failCount >= FAIL_LIMIT && !s.offline) {
          s.offline = true;
          telegram("OFFLINE: " + h.name);
          if (h.powercycle) powerCycle(h);
        }
      }
    },
    host // WICHTIG: Objekt sicher über userdata (Parameter 4) übergeben!
  );
}

/************************************************
 MAIN LOOP / WATCHDOG / START
************************************************/
function runChecks() {
  lastLoopUptime = Shelly.getComponentStatus("sys").uptime;
  
  internetOk(function (ok) {
    if (!ok) {
      log("Internet DOWN - skipping checks");
      return;
    }
    for (let i = 0; i < HOSTS.length; i++) {
      checkHost(HOSTS[i]);
    }
  });
}

// Watchdog (alle 5 Minuten prüfen)
Timer.set(300000, true, function () {
  let currentUptime = Shelly.getComponentStatus("sys").uptime;
  let ageSeconds = currentUptime - lastLoopUptime;
  
  if (ageSeconds > (CHECK_INTERVAL / 1000) * 3) {
    log("Watchdog alert");
    telegram("WATCHDOG ALERT");    
    if (ENABLE_AUTO_REBOOT) {
      Shelly.call("Shelly.Reboot");
    }
  }
});

// START-SEQUENZ (Entzerrt, um RAM-Überlauf durch zeitgleiche HTTP/HTTPS Requests zu verhindern)
let initUptime = Shelly.getComponentStatus("sys").uptime;
lastLoopUptime = initUptime;

log("Monitoring started");

// Wir warten 3 Sekunden vor dem Telegram-Versand (HTTPS braucht viel RAM)
Timer.set(3000, false, function() {
  telegram("serverMon started.");
  
  // Wir warten nochmal 3 Sekunden vor den regulären Checks
  Timer.set(3000, false, function() {
    runChecks();
    Timer.set(CHECK_INTERVAL, true, runChecks); // Ab hier normal im 60s Intervall
  });
});