// Configure this to your deployed Worker origin.
const API_BASE = window.WEATHERALERTS_API_BASE || "https://weatheralerts.YOUR-SUBDOMAIN.workers.dev";
const NTFY_BASE = "https://ntfy.sh";

async function load() {
  const status = document.getElementById("status");
  const table = document.getElementById("matrix");
  const tbody = table.querySelector("tbody");

  try {
    const res = await fetch(`${API_BASE}/api/locations`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const locations = await res.json();

    if (!locations.length) {
      status.textContent = "No locations configured yet.";
      return;
    }

    for (const loc of locations) {
      const tr = document.createElement("tr");
      tr.appendChild(cell(loc.name));
      tr.appendChild(topicCell(loc.topics.summary));
      tr.appendChild(topicCell(loc.topics.frost));
      tr.appendChild(topicCell(loc.topics.rain));
      tr.appendChild(topicCell(loc.topics.snow));
      tbody.appendChild(tr);
    }

    status.hidden = true;
    table.hidden = false;
  } catch (err) {
    status.textContent = `Failed to load locations: ${err.message}`;
  }
}

function cell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

function topicCell(topic) {
  const td = document.createElement("td");
  const a = document.createElement("a");
  a.href = `${NTFY_BASE}/${topic}`;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "Subscribe";
  a.title = topic;
  td.appendChild(a);
  return td;
}

load();
