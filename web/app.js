// Configure this to your deployed Worker origin.
const API_BASE = window.WEATHERALERTS_API_BASE || "https://weather-alerts-canada.matthew-taormina.workers.dev";
const NTFY_BASE = "https://ntfy.sh";
const PERIODS = ["1hr", "3hr", "6hr", "12hr", "1d", "3d", "7d"];

async function load() {
  const status = document.getElementById("status");
  const container = document.getElementById("matrix");

  try {
    const res = await fetch(`${API_BASE}/api/locations`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const locations = await res.json();

    if (!locations.length) {
      status.textContent = "No locations configured yet.";
      return;
    }

    container.innerHTML = "";
    for (const loc of locations) {
      const section = document.createElement("section");
      section.className = "city";
      const h2 = document.createElement("h2");
      h2.textContent = loc.name;
      section.appendChild(h2);

      const table = document.createElement("table");
      const thead = document.createElement("thead");
      const trh = document.createElement("tr");
      trh.appendChild(th("Mode"));
      for (const p of PERIODS) trh.appendChild(th(p));
      thead.appendChild(trh);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      for (const mode of ["interval", "next"]) {
        const tr = document.createElement("tr");
        tr.appendChild(td(mode));
        for (const p of PERIODS) {
          tr.appendChild(topicCell(loc.topics[mode][p]));
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      section.appendChild(table);
      container.appendChild(section);
    }

    status.hidden = true;
  } catch (err) {
    status.textContent = `Failed to load locations: ${err.message}`;
  }
}

function th(text) {
  const el = document.createElement("th");
  el.textContent = text;
  return el;
}

function td(text) {
  const el = document.createElement("td");
  el.textContent = text;
  return el;
}

function topicCell(topic) {
  const td = document.createElement("td");
  const a = document.createElement("a");
  a.href = `${NTFY_BASE}/${topic}`;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "subscribe";
  a.title = topic;
  td.appendChild(a);
  return td;
}

load();
