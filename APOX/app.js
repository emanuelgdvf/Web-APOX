(() => {
  const TOKEN_KEY = "apox_admin_token_v1";

  const DEFAULT_DATA = {
    settings: {
      clubFullName: "Associação Apodiense de Xadrez",
      tagline: "Pensar. Planejar. Executar.",
      description: "Promovendo o xadrez em Apodi/RN desde 30/09/2024.",
      instagram: "https://www.instagram.com/apox.clube/",
      updatedAt: "Atualizado em 23/12/2026"
    },
    posts: [
      {
        id: "post-2-copa-apox",
        title: "2ª Etapa Copa APOX de Xadrez",
        status: "Inscrições abertas",
        date: "30/08 (Domingo)",
        location: "A definir (em breve)",
        format: "Sistema Suíço · 6 rodadas · 10+5",
        schedule: "13:00 credenciamento · 13:30 congresso técnico · 14:00 1ª rodada",
        fees: "R$ 10,00 geral · R$ 5,00 sub-16 · Gratuito feminino",
        deadline: "Até 28/08 · ID LBX obrigatório",
        summary: "Estratégia, concentração e superação. Etapa válida pelo circuito oficial da Associação Apodiense de Xadrez.",
        link: ""
      }
    ],
    players: [],
    tournaments: [
      {
        id: "tourn-1-copa-apox",
        title: "1ª Etapa Copa APOX de Xadrez — 1º Torneio de Xadrez Rápido",
        date: "26/07",
        location: "Escola Estadual Prof. Antônio Dantas (AD)",
        format: "Sistema Suíço · 6 rodadas · 10+5",
        summary: "Etapa inaugural da Copa APOX de Xadrez em Apodi/RN. A classificação completa pode ser preenchida pela área de administrador.",
        participants: []
      }
    ],
    news: []
  };

  let state = clone(DEFAULT_DATA);
  let authToken = sessionStorage.getItem(TOKEN_KEY) || "";
  let isAdmin = false;
  let adminEmail = "";
  let emailDeliveryConfigured = false;
  let authorizedEmails = { email1: "", email2: "", email3: "" };
  let pendingLoginEmail = "";
  let isSaving = false;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return "";
  }

  function authHeaders(extra = {}) {
    const headers = { ...extra };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    return headers;
  }

  let toastTimer;
  function showToast(message) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  function getBadgeClass(status) {
    if (status === "Inscrições abertas") return "badge badge-open";
    if (status === "Confirmado") return "badge badge-confirmed";
    return "badge";
  }

  // Sincronização com o banco de dados D1 na nuvem
  async function loadFromServer() {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error("Falha ao carregar dados.");
      const json = await res.json();
      if (json && json.data) {
        state = {
          settings: { ...DEFAULT_DATA.settings, ...(json.data.settings || {}) },
          posts: Array.isArray(json.data.posts) ? json.data.posts : [],
          players: Array.isArray(json.data.players) ? json.data.players : [],
          tournaments: Array.isArray(json.data.tournaments) ? json.data.tournaments : [],
          news: Array.isArray(json.data.news) ? json.data.news : []
        };
        state.settings.description = String(state.settings.description || "")
          .replace(/\s*Mais que um jogo, uma ferramenta para a vida\.?\s*$/i, "")
          .trim() || DEFAULT_DATA.settings.description;
      }
    } catch {
      showToast("Não foi possível conectar ao banco de dados agora.");
    }


    if (authToken) {
      try {
        const authRes = await fetch("/api/auth/check", { headers: authHeaders() });
        const authJson = await authRes.json();
        isAdmin = Boolean(authJson && authJson.authenticated);
        if (isAdmin) {
          adminEmail = authJson.email || "";
          emailDeliveryConfigured = Boolean(authJson.emailDeliveryConfigured);
          if (authJson.authorizedEmails) {
            authorizedEmails = {
              email1: authJson.authorizedEmails.email1 || "",
              email2: authJson.authorizedEmails.email2 || "",
              email3: authJson.authorizedEmails.email3 || ""
            };
          }
        } else {
          authToken = "";
          adminEmail = "";
          sessionStorage.removeItem(TOKEN_KEY);
        }
      } catch {
        isAdmin = false;
      }
    }
    renderAll();
  }

  async function saveToServer(successMessage) {
    if (isSaving) return false;
    isSaving = true;
    const statusEl = document.getElementById("adminBannerStatusText");
    if (statusEl) statusEl.textContent = "Salvando no banco de dados...";

    try {
      const res = await fetch("/api/data", {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(state)
      });

      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        isAdmin = false;
        authToken = "";
        sessionStorage.removeItem(TOKEN_KEY);
        closeAdminModal();
        renderAdminState();
        showToast("Sessão expirada. Entre novamente como administrador.");
        return false;
      }
      if (!res.ok) {
        throw new Error(json.error || "Erro ao salvar no banco de dados.");
      }

      if (json.data) {
        state = json.data;
      }
      if (statusEl) statusEl.textContent = "Modo administrador ativo (salvo na nuvem — visível em todos os dispositivos)";
      renderAll();
      if (successMessage) showToast(successMessage);
      return true;
    } catch (err) {
      if (statusEl) statusEl.textContent = "Erro ao sincronizar — tente novamente";
      showToast(err.message || "Falha ao salvar no banco de dados.");
      return false;
    } finally {
      isSaving = false;
    }
  }

  // Renderização principal
  function renderAll() {
    renderSettings();
    renderPosts();
    renderRanking();
    renderTournaments();
    renderNews();
    renderAnalysisBrowser();
    renderAdminState();
    renderAdminLists();
  }

  function renderSettings() {
    const s = state.settings;
    document.getElementById("siteClubFullName").textContent = s.clubFullName;
    document.getElementById("siteTagline").textContent = s.tagline;
    document.getElementById("siteDescription").textContent = s.description;
    document.getElementById("siteUpdatedAt").textContent = s.updatedAt;

    const igLink = document.getElementById("siteInstagramLink");
    const safeIg = safeUrl(s.instagram);
    igLink.href = safeIg || "https://www.instagram.com/apox.clube/";
  }

  function renderPosts() {
    const container = document.getElementById("postsContainer");
    if (!state.posts.length) {
      container.innerHTML = `<div class="post-card"><div class="post-card-body"><p class="post-summary">Nenhum aviso ou próximo torneio publicado ainda.</p></div></div>`;
      return;
    }

    container.innerHTML = state.posts.map((post) => {
      const link = safeUrl(post.link);
      const imgUrl = safeUrl(post.image);
      return `
        <article class="post-card">
          ${imgUrl ? `<img class="post-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(post.title)}" loading="lazy">` : ""}
          <div class="post-card-body">
            <div class="post-top">
              <h3 class="post-title">${escapeHtml(post.title)}</h3>
              <span class="${getBadgeClass(post.status)}">${escapeHtml(post.status || "Aviso")}</span>
            </div>
            <dl class="post-meta">
              ${post.date ? `<div><dt>Data</dt><dd>${escapeHtml(post.date)}</dd></div>` : ""}
              ${post.location ? `<div><dt>Local</dt><dd>${escapeHtml(post.location)}</dd></div>` : ""}
              ${post.format ? `<div><dt>Sistema / Ritmo</dt><dd>${escapeHtml(post.format)}</dd></div>` : ""}
              ${post.schedule ? `<div><dt>Horários</dt><dd>${escapeHtml(post.schedule)}</dd></div>` : ""}
              ${post.fees ? `<div><dt>Inscrições</dt><dd>${escapeHtml(post.fees)}</dd></div>` : ""}
              ${post.deadline ? `<div><dt>Prazo</dt><dd>${escapeHtml(post.deadline)}</dd></div>` : ""}
            </dl>
            ${post.summary ? `<p class="post-summary">${escapeHtml(post.summary)}</p>` : ""}
            ${link ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Fazer inscrição</a>` : ""}
          </div>
        </article>
      `;
    }).join("");
  }

  function getSortedPlayers() {
    return [...state.players].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
  }

  function renderRanking() {
    const tbody = document.getElementById("rankingBody");
    const countEl = document.getElementById("rankingCount");
    const query = document.getElementById("rankingSearch").value.trim().toLowerCase();
    const cat = document.getElementById("rankingCategoryFilter").value;

    const sorted = getSortedPlayers();
    const filtered = sorted.filter((p) => {
      const matchCat = cat === "all" ||
        p.category === cat ||
        (cat === "Feminino" && p.gender === "Feminino");
      const matchQuery = !query ||
        String(p.name || "").toLowerCase().includes(query) ||
        String(p.lbx || "").toLowerCase().includes(query);
      return matchCat && matchQuery;
    });

    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "jogador" : "jogadores"}`;

    if (!state.players.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-cell">
            Nenhum jogador cadastrado ainda.
          </td>
        </tr>
      `;
      return;
    }

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-cell">Nenhum jogador encontrado com esse filtro.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map((player) => {
      const rank = sorted.indexOf(player) + 1;
      return `
        <tr>
          <td class="col-num"><strong>${rank}º</strong></td>
          <td><strong>${escapeHtml(player.name)}</strong></td>
          <td>${escapeHtml(player.lbx || "—")}</td>
          <td>${escapeHtml(player.category || "Absoluto")}</td>
          <td class="col-num">${Number(player.games) || 0}</td>
          <td class="col-num"><span class="rating-pill">${Number(player.rating) || 0}</span></td>
        </tr>
      `;
    }).join("");
  }

  const tournamentViewState = new Map();

  function getTournView(tournId) {
    if (!tournamentViewState.has(tournId)) {
      tournamentViewState.set(tournId, { open: false, tab: "initial", round: 1 });
    }
    return tournamentViewState.get(tournId);
  }

  function findClubPlayer(name) {
    const key = String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    if (!key) return null;
    return (state.players || []).find((pl) => {
      const pk = String(pl.name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
      return pk === key;
    }) || null;
  }

  function getParticipantRating(pt) {
    if (pt && pt.rating !== undefined && String(pt.rating).trim() !== "") {
      const n = Number(pt.rating);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const club = findClubPlayer(pt?.name);
    const cn = Number(club?.rating || 0);
    return Number.isFinite(cn) && cn > 0 ? cn : 0;
  }

  function getTournamentRoundCount(tourn, parts) {
    const explicit = Number(tourn.roundsCount || 0);
    let maxR = Number.isFinite(explicit) && explicit > 0 ? explicit : 0;
    for (const p of parts) {
      if (Array.isArray(p.rounds) && p.rounds.length > maxR) {
        maxR = p.rounds.length;
      }
    }
    return maxR;
  }

  function getTournamentGames(tourn) {
    const games = tourn && tourn.games;
    if (!games || typeof games !== "object" || Array.isArray(games)) return {};
    return games;
  }

  function tournamentGameKey(round, a, b) {
    const n1 = Math.max(0, Math.trunc(Number(a) || 0));
    const n2 = Math.max(0, Math.trunc(Number(b) || 0));
    const lo = Math.min(n1, n2);
    const hi = Math.max(n1, n2);
    return `${Math.max(1, Math.trunc(Number(round) || 1))}-${lo}-${hi}`;
  }

  function normalizeChessComUrl(raw) {
    let value = String(raw || "").trim();
    if (!value) return "";
    if (!/^https?:\/\//i.test(value)) value = "https://" + value;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      if (!/(^|\.)chess\.com$/i.test(parsed.hostname)) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Torneios eliminatórios (mata-mata): chave, resultados e rótulos     */
  /* ------------------------------------------------------------------ */

  function getTournamentKnockout(tourn) {
    const k = tourn && tourn.knockout;
    if (!k || typeof k !== "object" || !Array.isArray(k.rounds) || !k.rounds.length) return null;
    return k;
  }

  function isKnockoutPlaceholderName(name) {
    const key = String(name || "").trim().toLowerCase();
    return !key || /^w\.?\s*o\.?(\s+duplo)?$/.test(key) || /^s\/\s*placar$/.test(key) || key === "a definir" || key === "bye";
  }

  function parseKnockoutScore(raw) {
    const s = String(raw == null ? "" : raw).replace(",", ".").trim();
    if (!s || !/^\d+(?:\.\d+)?$/.test(s)) return null;
    return Number(s);
  }

  function formatKnockoutResult(match) {
    if (!match) return "—";
    const isNoScore = (v) => /^s\/\s*placar$/i.test(v);
    const ws = String(match.whiteScore || "").trim();
    const bs = String(match.blackScore || "").trim();
    if (ws && bs && !isNoScore(ws) && !isNoScore(bs)) return `${ws} – ${bs}`;
    const explicit = String(match.result || "").trim();
    if (explicit) return explicit.replace(/\s+x\s+/i, " – ");
    return "s/ placar";
  }

  function getTournamentRoundLabel(tourn, roundNumber) {
    const k = getTournamentKnockout(tourn);
    if (k) {
      const r = k.rounds[roundNumber - 1];
      if (r) {
        if (r.preliminary) return "Fase preliminar";
        return [r.label, r.stage].filter(Boolean).join(" — ") || `Rodada ${roundNumber}`;
      }
    }
    return `Rodada ${roundNumber}`;
  }

  function buildKnockoutPairings(tourn, roundIndex) {
    const k = getTournamentKnockout(tourn);
    if (!k) return [];
    const round = k.rounds[roundIndex];
    if (!round || !Array.isArray(round.matches)) return [];
    const roundNumber = roundIndex + 1;
    const games = getTournamentGames(tourn);
    const pairings = [];
    round.matches.forEach((m, idx) => {
      if (!m) return;
      const key = `${roundNumber}-m${idx + 1}`;
      const game = games[key] && typeof games[key] === "object" ? games[key] : null;
      pairings.push({
        white: String(m.white || "").trim() || "A definir",
        black: String(m.black || "").trim() || "A definir",
        result: formatKnockoutResult(m),
        key,
        game,
        round: roundNumber,
        whiteStart: 0,
        blackStart: 0,
        winner: m.winner || ""
      });
    });
    return pairings;
  }

  function buildRoundPairings(parts, roundIndex, tourn) {
    if (getTournamentKnockout(tourn)) return buildKnockoutPairings(tourn, roundIndex);
    const roundNumber = roundIndex + 1;
    const games = getTournamentGames(tourn);
    const byStart = new Map();
    parts.forEach((p, idx) => {
      const sr = Number(p.startRank) || idx + 1;
      byStart.set(sr, p);
    });

    const seen = new Set();
    const pairings = [];
    const byes = [];

    parts.forEach((p, idx) => {
      const sr = Number(p.startRank) || idx + 1;
      const r = Array.isArray(p.rounds) ? p.rounds[roundIndex] : null;
      if (!r || (!r.opp && !r.res)) return;

      const oppNum = Number(r.opp || 0);
      if (!oppNum || r.opp === "0000" || r.opp === "0") {
        const resLabel = r.res === "1" || r.res === "+" ? "1 - 0 (BYE)" : r.res === "H" || r.res === "=" ? "½ (BYE)" : r.res || "BYE";
        byes.push({ white: p.name, result: resLabel, black: "BYE", key: null, game: null, round: roundNumber });
        return;
      }

      const key = tournamentGameKey(roundNumber, sr, oppNum);
      if (seen.has(key)) return;
      seen.add(key);

      const opp = byStart.get(oppNum);
      const color = String(r.color || "").toLowerCase();
      let whiteName = p.name;
      let blackName = opp ? opp.name : `#${oppNum}`;
      let whiteStart = sr;
      let blackStart = oppNum;
      let res = r.res;

      if (color === "b") {
        whiteName = opp ? opp.name : `#${oppNum}`;
        blackName = p.name;
        whiteStart = oppNum;
        blackStart = sr;
        if (res === "1") res = "0 – 1";
        else if (res === "0") res = "1 – 0";
        else if (res === "=") res = "½ – ½";
        else if (res === "+") res = "– – +";
        else if (res === "-") res = "+ – –";
      } else {
        if (res === "1") res = "1 – 0";
        else if (res === "0") res = "0 – 1";
        else if (res === "=") res = "½ – ½";
        else if (res === "+") res = "+ – –";
        else if (res === "-") res = "– – +";
      }

      const game = games[key] && typeof games[key] === "object" ? games[key] : null;
      pairings.push({
        white: whiteName,
        result: res || "—",
        black: blackName,
        key,
        game,
        round: roundNumber,
        whiteStart,
        blackStart
      });
    });

    return [...pairings, ...byes];
  }

  function renderKnockoutMatchCard(match) {
    if (!match) return "";
    const sideHtml = (name, score, side) => {
      const isWinner = match.winner === side;
      const isLoser = Boolean(match.winner) && !isWinner;
      const rawScore = String(score || "").trim();
      const shownScore = /^s\/\s*placar$/i.test(rawScore) ? "" : rawScore;
      const displayName = String(name || "").trim() || "A definir";
      const placeholder = isKnockoutPlaceholderName(displayName);
      return `
        <div class="knockout-side${isWinner ? " is-winner" : ""}${isLoser ? " is-loser" : ""}">
          <span class="knockout-player${placeholder ? " is-placeholder" : ""}">${escapeHtml(displayName)}</span>
          <span class="knockout-score">${escapeHtml(shownScore || "–")}</span>
        </div>
      `;
    };
    const result = formatKnockoutResult(match);
    const noScore = /^s\/\s*placar$/i.test(result);
    return `
      <div class="knockout-match${match.winner ? " has-winner" : ""}">
        ${sideHtml(match.white, match.whiteScore, "white")}
        ${sideHtml(match.black, match.blackScore, "black")}
        ${noScore ? `<div class="knockout-match-note">Sem placar registrado</div>` : ""}
      </div>
    `;
  }

  function renderKnockoutBracket(tourn) {
    const k = getTournamentKnockout(tourn);
    if (!k) return "";
    const rounds = Array.isArray(k.rounds) ? k.rounds : [];
    const prelimRounds = rounds.filter((r) => r && r.preliminary);
    const mainRounds = rounds.filter((r) => r && !r.preliminary);
    const champion = String(k.champion || "").trim();

    const prelimHtml = prelimRounds.map((r) => {
      const cards = (r.matches || []).map((m) => renderKnockoutMatchCard(m)).join("");
      return `
        <div class="knockout-prelim">
          <div class="knockout-prelim-head">
            <span class="knockout-round-name">${escapeHtml(r.label || "Fase preliminar")}</span>
            ${r.stage ? `<span class="knockout-round-stage">${escapeHtml(r.stage)}</span>` : ""}
          </div>
          <div class="knockout-prelim-matches">${cards}</div>
        </div>
      `;
    }).join("");

    const columnsHtml = mainRounds.map((r) => {
      const cards = (r.matches || []).map((m) => renderKnockoutMatchCard(m)).join("");
      return `
        <div class="knockout-round">
          <div class="knockout-round-head">
            <span class="knockout-round-name">${escapeHtml(r.label || "")}</span>
            ${r.stage ? `<span class="knockout-round-stage">${escapeHtml(r.stage)}</span>` : ""}
          </div>
          <div class="knockout-round-matches">${cards}</div>
        </div>
      `;
    }).join("");

    if (!prelimHtml && !columnsHtml) {
      return `<p class="tournament-summary">A chave eliminatória ainda não foi cadastrada.</p>`;
    }

    const championHtml = champion
      ? `
        <div class="knockout-champion">
          <span class="knockout-champion-label">♛ Campeão</span>
          <strong class="knockout-champion-name">${escapeHtml(champion)}</strong>
        </div>
      `
      : "";

    return `
      <div class="knockout-wrap">
        ${championHtml}
        ${prelimHtml}
        ${columnsHtml ? `
          <p class="knockout-scroll-hint">Deslize para o lado para acompanhar as fases →</p>
          <div class="knockout-scroll">
            <div class="knockout-bracket">${columnsHtml}</div>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderTournTabContent(tourn, parts, view) {
    const roundCount = getTournamentRoundCount(tourn, parts);
    const knockout = getTournamentKnockout(tourn);

    if (knockout && (view.tab === "bracket" || view.tab === "initial" || view.tab === "crosstable")) {
      return renderKnockoutBracket(tourn);
    }

    if (view.tab === "initial") {
      const initialList = parts
        .map((p, idx) => ({
          ...p,
          _sr: Number(p.startRank) || 0,
          _rating: getParticipantRating(p),
          _idx: idx
        }))
        .sort((a, b) => {
          if (a._sr && b._sr) return a._sr - b._sr;
          if (b._rating !== a._rating) return b._rating - a._rating;
          return (Number(a.pos) || a._idx + 1) - (Number(b.pos) || b._idx + 1);
        });

      const rows = initialList.length
        ? initialList.map((p, idx) => `
            <tr>
              <td class="col-num">${escapeHtml(p._sr || idx + 1)}</td>
              <td>${escapeHtml(p.name)}</td>
              <td class="col-num">${p._rating ? escapeHtml(p._rating) : "—"}</td>
            </tr>
          `).join("")
        : `<tr><td colspan="3" class="empty-cell">Ranking inicial ainda não preenchido.</td></tr>`;

      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="col-num">Nº</th>
                <th>Nome</th>
                <th class="col-num">Rating</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }

    if (view.tab === "standings") {
      const rows = parts.length
        ? parts.map((pt, idx) => {
            const rating = getParticipantRating(pt);
            const startNum = Number(pt.startRank) || idx + 1;
            return `
              <tr>
                <td class="col-num"><strong>${escapeHtml(pt.pos)}</strong></td>
                <td class="col-num">${escapeHtml(startNum)}</td>
                <td>${escapeHtml(pt.name)}</td>
                <td class="col-num">${rating ? escapeHtml(rating) : "—"}</td>
                <td class="col-num">${escapeHtml(pt.points || "—")}</td>
              </tr>
            `;
          }).join("")
        : `<tr><td colspan="5" class="empty-cell">Classificação ainda não preenchida.</td></tr>`;

      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="col-num">Pos.</th>
                <th class="col-num">Nº</th>
                <th>Nome</th>
                <th class="col-num">Rating</th>
                <th class="col-num">${knockout ? "Vitórias" : "Pts"}</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }

    if (view.tab === "rounds") {
      if (!roundCount) {
        return `<p class="tournament-summary">Nenhum emparceiramento de rodadas disponível ainda. Importe o arquivo <strong>TRF16 (.trf / .txt)</strong> do Swiss-Manager no painel administrativo para exibir todas as rodadas automaticamente.</p>`;
      }

      const blocks = Array.from({ length: roundCount }, (_, i) => {
        const rn = i + 1;
        const pairings = buildRoundPairings(parts, i, tourn);
        const rows = pairings.length
          ? pairings.map((m) => {
              const g = m.game;
              const hasGame = Boolean(m.key && g && (String(g.url || "").trim() || String(g.pgn || "").trim()));
              const gameCell = hasGame
                ? `<button type="button" class="game-open-btn" data-tourn-game="${escapeHtml(m.key)}" data-tourn-id="${escapeHtml(tourn.id)}" aria-label="Ver partida: ${escapeHtml(m.white)} x ${escapeHtml(m.black)}" title="Ver partida (tabuleiro / Chess.com)"><span aria-hidden="true">♟</span></button>`
                : `<span class="game-open-empty" aria-hidden="true">—</span>`;
              return `
                <tr>
                  <td>${escapeHtml(m.white)}</td>
                  <td class="col-num"><span class="tourn-result-badge">${escapeHtml(m.result)}</span></td>
                  <td>${escapeHtml(m.black)}</td>
                  <td class="col-game">${gameCell}</td>
                </tr>
              `;
            }).join("")
          : `<tr><td colspan="4" class="empty-cell">Sem partidas registradas para ${escapeHtml(getTournamentRoundLabel(tourn, rn))}.</td></tr>`;

        return `
          <div class="tourn-round-block">
            <h4 class="tourn-round-title">${escapeHtml(getTournamentRoundLabel(tourn, rn))}</h4>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Brancas</th>
                    <th class="col-num">Resultado</th>
                    <th>Pretas</th>
                    <th class="col-game">Jogo</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        `;
      }).join("");

      return blocks;
    }

    // Quadro cruzado
    if (!roundCount) {
      return `<p class="tournament-summary">O quadro cruzado aparece automaticamente quando o torneio é importado de um arquivo <strong>TRF16 (.trf / .txt)</strong> do Swiss-Manager contendo os resultados por rodada.</p>`;
    }

    // Mapa de startRank -> posição final (Pos.) para exibir o número da classificação como nos prints
    const posByStartRank = new Map();
    parts.forEach((p, idx) => {
      const sr = Number(p.startRank) || idx + 1;
      posByStartRank.set(sr, Number(p.pos) || idx + 1);
    });

    const roundHeaders = Array.from({ length: roundCount }, (_, i) => `<th class="col-round">R${i + 1}</th>`).join("");
    const bodyRows = parts.map((p) => {
      const cells = Array.from({ length: roundCount }, (_, i) => {
        const r = Array.isArray(p.rounds) ? p.rounds[i] : null;
        if (!r || (!r.opp && !r.res)) return `<td class="col-round">—</td>`;
        const oppRaw = !r.opp || r.opp === "0000" || r.opp === "0" ? 0 : Number(r.opp);
        const oppDisplay = oppRaw ? (posByStartRank.get(oppRaw) || oppRaw) : "";
        const rawColor = String(r.color || "").toLowerCase();
        const colPt = rawColor === "w" ? "b" : rawColor === "b" ? "p" : "";
        const resRaw = String(r.res || "");
        const resDisp = resRaw === "=" ? "½" : resRaw === "+" ? "1" : resRaw === "-" ? "0" : resRaw;
        const cls = resRaw === "1" || resRaw === "+" ? "ct-win" : resRaw === "0" || resRaw === "-" ? "ct-loss" : resRaw === "=" || resRaw === "H" ? "ct-draw" : "";
        const label = oppDisplay ? `${oppDisplay}${colPt} ${resDisp}` : (resDisp || "—");
        return `<td class="col-round ${cls}">${escapeHtml(label)}</td>`;
      }).join("");

      return `
        <tr>
          <td class="col-num"><strong>${escapeHtml(p.pos)}</strong></td>
          <td>${escapeHtml(p.name)}</td>
          ${cells}
          <td class="col-num"><strong>${escapeHtml(p.points || "—")}</strong></td>
        </tr>
      `;
    }).join("");

    return `
      <div class="table-wrap">
        <table class="data-table crosstable">
          <thead>
            <tr>
              <th class="col-num">Pos.</th>
              <th>Nome</th>
              ${roundHeaders}
              <th class="col-num">Pts</th>
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
    `;
  }

  function openTournamentGame(tournId, gameKey) {
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) return;
    const saved = getTournamentGames(tourn)[gameKey];
    if (!saved || typeof saved !== "object") return;

    const url = safeUrl(saved.url);
    const pgn = String(saved.pgn || "").trim();
    if (!url && !pgn) return;

    const parts = Array.isArray(tourn.participants) ? tourn.participants : [];
    const roundNum = Math.max(1, Math.trunc(Number(String(gameKey).split("-")[0]) || 1));
    const pairing = buildRoundPairings(parts, roundNum - 1, tourn).find((p) => p.key === gameKey);
    const title = pairing ? `${pairing.white} x ${pairing.black}` : tourn.title;
    const resultLabel = pairing ? String(pairing.result || "").replace(/ /g, "\u00A0") : "";
    const subtitle = [tourn.title, getTournamentRoundLabel(tourn, roundNum), resultLabel].filter(Boolean).join(" · ");

    const viewer = window.ApoxPgn;
    const opened = viewer && typeof viewer.openGameViewer === "function"
      ? viewer.openGameViewer({
          pgn,
          url,
          title,
          subtitle,
          white: pairing ? pairing.white : "",
          black: pairing ? pairing.black : ""
        })
      : false;
    if (!opened) showToast("Não foi possível abrir o visualizador da partida.");
  }

  /* ------------------------------------------------------------------ */
  /* Análise de partidas: navegador de partidas dos torneios (público)   */
  /* ------------------------------------------------------------------ */

  let analysisTournId = "";
  let analysisRoundFilter = "all";
  let analysisSearchQuery = "";
  let analysisActiveKey = "";

  function hasLinkedGame(game) {
    return Boolean(game && typeof game === "object" && (String(game.url || "").trim() || String(game.pgn || "").trim()));
  }

  function collectTournamentPairings(tourn) {
    const parts = tourn && Array.isArray(tourn.participants) ? tourn.participants : [];
    const roundCount = tourn ? getTournamentRoundCount(tourn, parts) : 0;
    const all = [];
    for (let r = 1; r <= roundCount; r++) {
      buildRoundPairings(parts, r - 1, tourn).forEach((p) => {
        all.push({ ...p, round: r });
      });
    }
    return all;
  }

  function findTournamentPairing(tourn, key) {
    const roundNum = Math.max(1, Math.trunc(Number(String(key).split("-")[0]) || 1));
    const parts = tourn && Array.isArray(tourn.participants) ? tourn.participants : [];
    return buildRoundPairings(parts, roundNum - 1, tourn).find((p) => p.key === key) || null;
  }

  function countPgnGames(pgnText) {
    const text = String(pgnText || "").trim();
    if (!text) return 0;
    const reader = window.ApoxPgn;
    if (reader && typeof reader.parsePgn === "function") {
      try {
        const parsed = reader.parsePgn(text);
        if (Array.isArray(parsed)) return parsed.length;
      } catch {}
    }
    return 1;
  }

  function getGamePgnCount(game) {
    if (!game || typeof game !== "object") return 0;
    return countPgnGames(game.pgn);
  }

  function gameTagsHtml(game) {
    if (!game) return "";
    const tags = [];
    const pgnCount = countPgnGames(game.pgn);
    if (pgnCount) {
      tags.push(`<span class="game-tag">${pgnCount > 1 ? `PGN (${pgnCount})` : "PGN"}</span>`);
    }
    if (safeUrl(game.url)) tags.push('<span class="game-tag game-tag-link">Chess.com</span>');
    return tags.join(" ");
  }

  function pairingRowHtml(tourn, pairing) {
    const hasGame = Boolean(pairing.key && hasLinkedGame(pairing.game));
    const active = hasGame && analysisActiveKey === `${tourn.id}|${pairing.key}`;
    const result = String(pairing.result || "—").replace(/ /g, "\u00A0");
    const emptyLabel = pairing.black === "BYE" ? "BYE" : "Sem PGN";
    const inner = `
      <span class="analysis-round-tag">R${escapeHtml(pairing.round)}</span>
      <span class="analysis-game-players"><strong>${escapeHtml(pairing.white)}</strong> x <strong>${escapeHtml(pairing.black)}</strong></span>
      <span class="tourn-result-badge">${escapeHtml(result)}</span>
      ${hasGame ? `<span class="analysis-game-tags">${gameTagsHtml(pairing.game)}</span>` : ""}
      <span class="analysis-game-action">${hasGame ? "Analisar" : emptyLabel}</span>
    `;
    if (!hasGame) {
      return `<div class="analysis-game-row is-static">${inner}</div>`;
    }
    return `<button type="button" class="analysis-game-row${active ? " is-active" : ""}" data-analysis-tourn="${escapeHtml(tourn.id)}" data-analysis-game="${escapeHtml(pairing.key)}">${inner}</button>`;
  }

  function renderAnalysisBrowser() {
    const tournSel = document.getElementById("analysisTournamentSelect");
    const roundSel = document.getElementById("analysisRoundSelect");
    const listEl = document.getElementById("analysisGamesList");
    if (!tournSel || !roundSel || !listEl) return;

    const tournaments = Array.isArray(state.tournaments) ? state.tournaments : [];
    if (!analysisTournId || !tournaments.some((t) => t.id === analysisTournId)) {
      const firstWithGame = tournaments.find((t) => {
        const games = getTournamentGames(t);
        return Object.keys(games).some((k) => hasLinkedGame(games[k]));
      });
      analysisTournId = (firstWithGame || tournaments[0] || {}).id || "";
    }

    tournSel.innerHTML = tournaments.length
      ? tournaments.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml([t.title, t.date].filter(Boolean).join(" · "))}</option>`).join("")
      : `<option value="">Nenhum torneio cadastrado</option>`;
    tournSel.value = analysisTournId;
    tournSel.disabled = !tournaments.length;

    const tourn = tournaments.find((t) => t.id === analysisTournId) || null;
    const parts = tourn && Array.isArray(tourn.participants) ? tourn.participants : [];
    const roundCount = tourn ? getTournamentRoundCount(tourn, parts) : 0;

    if (analysisRoundFilter !== "all") {
      const rn = Number(analysisRoundFilter);
      if (!Number.isInteger(rn) || rn < 1 || rn > roundCount) analysisRoundFilter = "all";
    }
    roundSel.innerHTML = `<option value="all">Todas as rodadas</option>` +
      Array.from({ length: roundCount }, (_, i) => `<option value="${i + 1}">${escapeHtml(getTournamentRoundLabel(tourn, i + 1))}</option>`).join("");
    roundSel.value = String(analysisRoundFilter);
    roundSel.disabled = roundCount === 0;

    const datalist = document.getElementById("analysisPlayersList");
    if (datalist) {
      const names = [...new Set(parts.map((p) => String(p.name || "").trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "pt-BR"));
      datalist.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}"></option>`).join("");
    }

    const searchInput = document.getElementById("analysisPlayerSearch");
    if (searchInput && searchInput.value !== analysisSearchQuery) searchInput.value = analysisSearchQuery;

    if (!tourn) {
      listEl.innerHTML = `<p class="analysis-games-empty">Nenhum torneio cadastrado ainda.</p>`;
      return;
    }

    const allPairings = collectTournamentPairings(tourn).filter((p) => p.key);
    const inRound = (p) => analysisRoundFilter === "all" || p.round === Number(analysisRoundFilter);
    const q = trfNormalizeKey(analysisSearchQuery);

    // Com busca: procura o jogador dentro do torneio selecionado e mostra as partidas dele
    if (q) {
      const matches = parts
        .filter((p) => trfNormalizeKey(p.name).includes(q))
        .sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));

      if (!matches.length) {
        listEl.innerHTML = `<p class="analysis-games-empty">Nenhum jogador encontrado neste torneio para “${escapeHtml(analysisSearchQuery.trim())}”.</p>`;
        return;
      }

      const maxPlayers = 12;
      const blocks = matches.slice(0, maxPlayers).map((p) => {
        const nameKey = trfNormalizeKey(p.name);
        const games = allPairings.filter((g) => inRound(g) && (trfNormalizeKey(g.white) === nameKey || trfNormalizeKey(g.black) === nameKey));
        const meta = [p.pos ? `${p.pos}º lugar` : "", p.points ? `${p.points} pts` : ""].filter(Boolean).join(" · ");
        const rows = games.length
          ? games.map((g) => pairingRowHtml(tourn, g)).join("")
          : `<p class="analysis-games-empty analysis-games-empty-sm">Sem partidas registradas${analysisRoundFilter === "all" ? "" : " nesta rodada"}.</p>`;
        return `
          <div class="analysis-player-block">
            <div class="analysis-player-head">
              <span class="analysis-player-name">${escapeHtml(p.name)}</span>
              ${meta ? `<span class="analysis-player-meta">${escapeHtml(meta)}</span>` : ""}
            </div>
            <div class="analysis-player-games">${rows}</div>
          </div>
        `;
      }).join("");

      const more = matches.length > maxPlayers
        ? `<p class="analysis-games-empty">Mostrando ${maxPlayers} de ${matches.length} jogadores. Refine a busca para encontrar um jogador específico.</p>`
        : "";
      listEl.innerHTML =
        `<p class="analysis-games-title">${matches.length === 1 ? "1 jogador encontrado" : matches.length + " jogadores encontrados"}</p>` +
        blocks + more;
      return;
    }

    // Sem busca: partidas com PGN ou link disponíveis no torneio/rodada
    const available = allPairings.filter((p) => inRound(p) && hasLinkedGame(p.game));
    if (!available.length) {
      listEl.innerHTML = `<p class="analysis-games-empty">Nenhuma partida com PGN ou link do Chess.com cadastrada ${analysisRoundFilter === "all" ? "neste torneio" : "nesta rodada"}. Use a busca acima para procurar um jogador ou envie um PGN próprio abaixo.</p>`;
      return;
    }
    listEl.innerHTML =
      `<p class="analysis-games-title">${available.length === 1 ? "1 partida disponível para análise" : available.length + " partidas disponíveis para análise"}</p>` +
      available.map((p) => pairingRowHtml(tourn, p)).join("");
  }

  function openAnalysisGame(tournId, key, scrollToBoard) {
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) return;
    const saved = getTournamentGames(tourn)[key];
    if (!hasLinkedGame(saved)) return;

    const pairing = findTournamentPairing(tourn, key);
    const url = safeUrl(saved.url);
    const pgn = String(saved.pgn || "").trim();
    const roundNum = pairing ? pairing.round : Math.max(1, Math.trunc(Number(String(key).split("-")[0]) || 1));
    const who = pairing ? `${pairing.white} x ${pairing.black}` : tourn.title;
    const notice = `O PGN da partida ${who} (${getTournamentRoundLabel(tourn, roundNum)}) ainda não foi cadastrado.` + (url ? " Use o botão abaixo para abri-la no Chess.com." : "");

    const viewer = window.ApoxPgn;
    const loaded = viewer && typeof viewer.loadAnalysisGame === "function"
      ? viewer.loadAnalysisGame({ pgn, url, notice, white: pairing ? pairing.white : "", black: pairing ? pairing.black : "" })
      : false;
    if (!loaded) {
      showToast("Não foi possível carregar a partida no tabuleiro.");
      return;
    }

    analysisActiveKey = `${tournId}|${key}`;
    renderAnalysisBrowser();

    if (scrollToBoard) {
      const layout = document.querySelector("#analise .pgn-layout");
      if (layout && typeof layout.scrollIntoView === "function") {
        const rect = layout.getBoundingClientRect();
        if (rect.top < 0 || rect.top > window.innerHeight * 0.6) {
          layout.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    }
  }

  // Cálculo e reversão de rating Elo do torneio (K = 30)
  const ELO_K_FACTOR = 30;

  function inferRatingTypeFromFormat(format) {
    const raw = String(format || "").toLowerCase();
    if (!raw) return "";
    if (raw.includes("blitz") || raw.includes("blits")) return "Blitz";
    if (raw.includes("rápid") || raw.includes("rapid")) return "Rápidas";
    const m = raw.match(/(\d{1,3})\s*\+\s*(\d{1,3})/);
    if (m) {
      const base = Number(m[1]);
      if (Number.isFinite(base) && base > 0) return base <= 5 ? "Blitz" : "Rápidas";
    }
    return "";
  }

  function getTournamentRatingType(t) {
    const stored = String(t && t.ratingType || "").trim();
    if (stored) return stored;
    return inferRatingTypeFromFormat(t && t.format) || "Rápidas";
  }

  function ratingTypeLabel(t) {
    return getTournamentRatingType(t) === "Blitz" ? "Rating de Blitz" : "Rating de Rápidas";
  }

  async function applyTournamentRating(tournId) {
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) return;
    if (tourn.ratingApplied) {
      showToast("O rating deste torneio já foi atualizado.");
      return;
    }

    const parts = Array.isArray(tourn.participants) ? tourn.participants : [];
    if (!parts.length) {
      showToast("Este torneio não possui participantes para atualizar o rating.");
      return;
    }

    const byStart = new Map();
    parts.forEach((p, idx) => {
      const sr = Number(p.startRank) || idx + 1;
      byStart.set(sr, p);
    });

    const hasRounds = parts.some((p) => Array.isArray(p.rounds) && p.rounds.some((r) => r && r.opp && r.opp !== "0000" && r.opp !== "0"));
    const ratingChanges = {};
    let updatedCount = 0;

    if (hasRounds) {
      // Elo real baseado nas partidas jogadas (descarta BYEs e W.O.s)
      const beforeRatings = new Map();
      parts.forEach((p, idx) => {
        const sr = Number(p.startRank) || idx + 1;
        const club = findMatchingClubPlayerForParticipant(p);
        const rVal = club ? (Number(club.rating) || 1500) : (Number(p.rating) || 1500);
        beforeRatings.set(sr, rVal);
      });

      parts.forEach((p, idx) => {
        const sr = Number(p.startRank) || idx + 1;
        const club = findMatchingClubPlayerForParticipant(p);
        const myRating = beforeRatings.get(sr) || 1500;
        let totalDelta = 0;
        let gamesPlayed = 0;

        (p.rounds || []).forEach((r) => {
          if (!r || !r.opp || r.opp === "0000" || r.opp === "0") return;
          if (r.res !== "1" && r.res !== "0" && r.res !== "=") return;
          const oppNum = Number(r.opp);
          const oppRating = beforeRatings.get(oppNum);
          if (!Number.isFinite(oppRating)) return;
          const score = r.res === "1" ? 1 : r.res === "=" ? 0.5 : 0;
          const expected = 1 / (1 + Math.pow(10, (oppRating - myRating) / 400));
          totalDelta += ELO_K_FACTOR * (score - expected);
          gamesPlayed += 1;
        });

        const roundedDelta = Math.round(totalDelta);
        p.delta = roundedDelta > 0 ? `+${roundedDelta}` : `${roundedDelta}`;

        if (club && gamesPlayed > 0) {
          club.rating = Math.max(100, (Number(club.rating) || 1500) + roundedDelta);
          club.games = (Number(club.games) || 0) + gamesPlayed;
          ratingChanges[club.id] = { delta: roundedDelta, games: gamesPlayed };
          p.playerId = club.id;
          updatedCount += 1;
        }
      });
    } else if (getTournamentKnockout(tourn)) {
      // Mata-mata: Elo pelas partidas com placar numérico (W.O., "-" e "✓" ficam de fora)
      const knockout = getTournamentKnockout(tourn);
      const knockoutGames = [];
      knockout.rounds.forEach((round) => {
        (Array.isArray(round.matches) ? round.matches : []).forEach((m) => {
          if (!m) return;
          if (isKnockoutPlaceholderName(m.white) || isKnockoutPlaceholderName(m.black)) return;
          const ws = parseKnockoutScore(m.whiteScore);
          const bs = parseKnockoutScore(m.blackScore);
          if (ws === null || bs === null || ws === bs) return;
          knockoutGames.push({ white: m.white, black: m.black, whiteWon: ws > bs });
        });
      });

      const ratingByName = new Map();
      parts.forEach((p) => {
        const club = findMatchingClubPlayerForParticipant(p);
        const rVal = club ? (Number(club.rating) || 1500) : (Number(p.rating) || 1500);
        ratingByName.set(trfNormalizeKey(p.name), rVal);
      });

      parts.forEach((p) => {
        const myKey = trfNormalizeKey(p.name);
        const myRating = ratingByName.get(myKey) || 1500;
        let totalDelta = 0;
        let gamesPlayed = 0;

        knockoutGames.forEach((g) => {
          const wk = trfNormalizeKey(g.white);
          const bk = trfNormalizeKey(g.black);
          let oppKey = null;
          let score = null;
          if (wk === myKey) {
            oppKey = bk;
            score = g.whiteWon ? 1 : 0;
          } else if (bk === myKey) {
            oppKey = wk;
            score = g.whiteWon ? 0 : 1;
          } else {
            return;
          }
          const oppRating = ratingByName.get(oppKey);
          if (!Number.isFinite(oppRating)) return;
          const expected = 1 / (1 + Math.pow(10, (oppRating - myRating) / 400));
          totalDelta += ELO_K_FACTOR * (score - expected);
          gamesPlayed += 1;
        });

        const roundedDelta = Math.round(totalDelta);
        p.delta = roundedDelta > 0 ? `+${roundedDelta}` : `${roundedDelta}`;

        const club = findMatchingClubPlayerForParticipant(p);
        if (club && gamesPlayed > 0) {
          club.rating = Math.max(100, (Number(club.rating) || 1500) + roundedDelta);
          club.games = (Number(club.games) || 0) + gamesPlayed;
          ratingChanges[club.id] = { delta: roundedDelta, games: gamesPlayed };
          p.playerId = club.id;
          updatedCount += 1;
        }
      });
    } else {
      // Sem rodadas: aplica as variações manuais salvas no campo "delta"
      parts.forEach((p) => {
        const club = findMatchingClubPlayerForParticipant(p);
        const deltaNum = Number(String(p.delta || "").replace(",", ".").replace("+", "").trim());
        if (club && Number.isFinite(deltaNum) && deltaNum !== 0) {
          const roundedDelta = Math.round(deltaNum);
          club.rating = Math.max(100, (Number(club.rating) || 1500) + roundedDelta);
          club.games = (Number(club.games) || 0) + 1;
          ratingChanges[club.id] = { delta: roundedDelta, games: 1 };
          p.playerId = club.id;
          updatedCount += 1;
        }
      });
    }

    if (!updatedCount) {
      showToast("Nenhum jogador vinculado ao ranking foi encontrado para atualizar. Use \"Quem é quem\" primeiro.");
      return;
    }

    tourn.ratingApplied = true;
    tourn.ratingChanges = ratingChanges;

    await saveToServer(
      `Rating atualizado para ${updatedCount} ${updatedCount === 1 ? "jogador" : "jogadores"} neste torneio.`
    );
  }

  async function removeTournamentRating(tournId) {
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn || !tourn.ratingApplied) return;

    const changes = tourn.ratingChanges && typeof tourn.ratingChanges === "object"
      ? tourn.ratingChanges
      : {};
    let revertedCount = 0;

    Object.entries(changes).forEach(([playerId, info]) => {
      const club = (state.players || []).find((pl) => pl.id === playerId);
      if (!club || !info) return;
      const d = Number(info.delta) || 0;
      const g = Number(info.games) || 0;
      club.rating = Math.max(100, (Number(club.rating) || 1500) - d);
      club.games = Math.max(0, (Number(club.games) || 0) - g);
      revertedCount += 1;
    });

    tourn.ratingApplied = false;
    tourn.ratingChanges = null;
    if (Array.isArray(tourn.participants)) {
      tourn.participants.forEach((p) => {
        p.delta = "";
      });
    }

    await saveToServer(
      `Rating removido (${revertedCount} ${revertedCount === 1 ? "jogador revertido" : "jogadores revertidos"}).`
    );
  }

  function renderTournaments() {
    const container = document.getElementById("tournamentsContainer");
    if (!state.tournaments.length) {
      container.innerHTML = `<div class="tournament-card"><div class="tournament-body"><p class="tournament-summary">Nenhum torneio registrado ainda.</p></div></div>`;
      return;
    }

    container.innerHTML = state.tournaments.map((t) => {
      const view = getTournView(t.id);
      const isKnockout = Boolean(getTournamentKnockout(t));
      if (isKnockout && !["bracket", "rounds", "standings"].includes(view.tab)) {
        view.tab = "bracket";
      }
      const parts = Array.isArray(t.participants)
        ? [...t.participants].sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999))
        : [];
      const roundCount = getTournamentRoundCount(t, parts);

      const rLabel = ratingTypeLabel(t);
      const isApplied = Boolean(t.ratingApplied);
      const ratingStatusHtml = `<div class="tourn-rating-status ${isApplied ? "is-applied" : ""}">${isApplied ? `${rLabel} atualizado` : `${rLabel} ainda não atualizado`}</div>`;
      const metaParts = [t.date, `${rLabel}`, t.location, t.format].filter(Boolean);
      const richMetaParts = [
        t.date,
        `${rLabel}`,
        parts.length ? `${parts.length} ${parts.length === 1 ? "participante" : "participantes"}` : "",
        roundCount ? `${roundCount} ${roundCount === 1 ? "rodada" : "rodadas"}` : "",
        t.playedGames ? `${t.playedGames} ${t.playedGames === 1 ? "partida jogada" : "partidas jogadas"}` : "",
        t.location,
        t.format,
        t.arbiter ? `Árbitro: ${t.arbiter}` : ""
      ].filter(Boolean);

      const podiumItems = [];
      if (parts[0]) podiumItems.push(`<li><strong>Campeão:</strong> ${escapeHtml(parts[0].name)}</li>`);
      if (parts[1]) podiumItems.push(`<li><strong>2º lugar:</strong> ${escapeHtml(parts[1].name)}</li>`);
      if (parts[2]) podiumItems.push(`<li><strong>3º lugar:</strong> ${escapeHtml(parts[2].name)}</li>`);

      const variationItems = parts
        .filter((p) => String(p.delta || "").trim() !== "")
        .map((p) => {
          const d = String(p.delta).trim();
          const cls = d.startsWith("+") ? "delta-pos" : d.startsWith("-") ? "delta-neg" : "";
          return `<div class="tourn-variation-item"><span>${escapeHtml(p.name)}</span><span class="${cls}">${escapeHtml(d)}</span></div>`;
        }).join("");

      const variationHtml = variationItems
        ? `<details class="tourn-variation"><summary>Variação de rating</summary><div class="tourn-variation-list">${variationItems}</div></details>`
        : "";

      const adminRatingBtnHtml = authToken
        ? (isApplied
            ? `<button type="button" class="tournament-rating-btn is-remove" data-tourn-remove-rating="${escapeHtml(t.id)}">Remover rating</button>`
            : `<button type="button" class="tournament-rating-btn" data-tourn-apply-rating="${escapeHtml(t.id)}">Atualizar rating</button>`)
        : "";

      const tabDefs = isKnockout
        ? [["bracket", "Mata-mata"], ["rounds", "Rodadas"], ["standings", "Classificação"]]
        : [["initial", "Ranking inicial"], ["rounds", "Rodadas"], ["standings", "Classificação"], ["crosstable", "Quadro cruzado"]];
      const tabsHtml = tabDefs.map(([key, label]) =>
        `<button type="button" role="tab" class="tourn-tab-btn ${view.tab === key ? "is-active" : ""}" data-tourn-tab="${key}" data-tourn-id="${escapeHtml(t.id)}">${label}</button>`
      ).join("");

      return `
        <article class="tournament-card ${view.open ? "is-open" : ""}" data-tourn-card="${escapeHtml(t.id)}">
          <div class="tournament-card-header">
            <div class="tournament-head">
              <h3>${escapeHtml(t.title)}</h3>
              <div class="tournament-meta">${escapeHtml(metaParts.join(" · "))}</div>
            </div>
            <div class="tournament-panel-actions">
              <button type="button" class="tournament-view-btn" data-tourn-open="${escapeHtml(t.id)}">Ver torneio</button>
              ${adminRatingBtnHtml}
            </div>
          </div>
          ${view.open ? `
            <div class="tournament-panel">
              <div class="tournament-panel-top">
                <div class="tournament-panel-info">
                  <h3>${escapeHtml(t.title)}</h3>
                  <div class="tournament-panel-meta">${escapeHtml(richMetaParts.join(" | "))}</div>
                  ${podiumItems.length ? `<ul class="tourn-podium">${podiumItems.join("")}</ul>` : ""}
                  ${ratingStatusHtml}
                  ${variationHtml}
                  ${t.summary && !podiumItems.length ? `<p class="tournament-summary">${escapeHtml(t.summary)}</p>` : ""}
                </div>
                <div class="tournament-panel-actions">
                  <button type="button" class="tournament-close-btn" data-tourn-close="${escapeHtml(t.id)}">Fechar</button>
                  ${adminRatingBtnHtml}
                </div>
              </div>
              <div class="tourn-tabs" role="tablist">
                ${tabsHtml}
              </div>
              <div class="tourn-tab-panel">
                ${renderTournTabContent(t, parts, view)}
              </div>
            </div>
          ` : ""}
        </article>
      `;
    }).join("");
  }

  document.getElementById("tournamentsContainer").addEventListener("click", async (e) => {
    const gameBtn = e.target.closest("[data-tourn-game]");
    if (gameBtn) {
      openTournamentGame(gameBtn.getAttribute("data-tourn-id"), gameBtn.getAttribute("data-tourn-game"));
      return;
    }

    const applyBtn = e.target.closest("[data-tourn-apply-rating]");
    if (applyBtn) {
      await applyTournamentRating(applyBtn.getAttribute("data-tourn-apply-rating"));
      return;
    }

    const removeBtn = e.target.closest("[data-tourn-remove-rating]");
    if (removeBtn) {
      await removeTournamentRating(removeBtn.getAttribute("data-tourn-remove-rating"));
      return;
    }

    const openBtn = e.target.closest("[data-tourn-open]");
    if (openBtn) {
      const id = openBtn.getAttribute("data-tourn-open");
      const view = getTournView(id);
      view.open = true;
      renderTournaments();
      return;
    }

    const closeBtn = e.target.closest("[data-tourn-close]");
    if (closeBtn) {
      const id = closeBtn.getAttribute("data-tourn-close");
      const view = getTournView(id);
      view.open = false;
      renderTournaments();
      return;
    }

    const tabBtn = e.target.closest("[data-tourn-tab]");
    if (tabBtn) {
      const id = tabBtn.getAttribute("data-tourn-id");
      const tab = tabBtn.getAttribute("data-tourn-tab");
      const view = getTournView(id);
      view.tab = tab;
      renderTournaments();
      return;
    }

    const roundBtn = e.target.closest("[data-tourn-round]");
    if (roundBtn) {
      const id = roundBtn.getAttribute("data-tourn-id");
      const rn = Number(roundBtn.getAttribute("data-tourn-round")) || 1;
      const view = getTournView(id);
      view.round = rn;
      renderTournaments();
    }
  });

  // Navegador de partidas dos torneios na seção Análise (público)
  const analysisTournSelectEl = document.getElementById("analysisTournamentSelect");
  if (analysisTournSelectEl) {
    analysisTournSelectEl.addEventListener("change", () => {
      analysisTournId = analysisTournSelectEl.value;
      analysisRoundFilter = "all";
      analysisActiveKey = "";
      renderAnalysisBrowser();
    });
  }

  const analysisRoundSelectEl = document.getElementById("analysisRoundSelect");
  if (analysisRoundSelectEl) {
    analysisRoundSelectEl.addEventListener("change", () => {
      analysisRoundFilter = analysisRoundSelectEl.value || "all";
      renderAnalysisBrowser();
    });
  }

  const analysisPlayerSearchEl = document.getElementById("analysisPlayerSearch");
  if (analysisPlayerSearchEl) {
    analysisPlayerSearchEl.addEventListener("input", () => {
      analysisSearchQuery = analysisPlayerSearchEl.value;
      renderAnalysisBrowser();
    });
  }

  const analysisGamesListEl = document.getElementById("analysisGamesList");
  if (analysisGamesListEl) {
    analysisGamesListEl.addEventListener("click", (e) => {
      const row = e.target.closest("[data-analysis-game]");
      if (!row) return;
      openAnalysisGame(row.getAttribute("data-analysis-tourn"), row.getAttribute("data-analysis-game"), true);
    });
  }

  function renderNews() {
    const container = document.getElementById("newsContainer");
    if (!container) return;
    if (!state.news.length) {
      container.innerHTML = `<article class="news-card"><div class="news-body"><p class="news-content">Nenhuma publicação geral ainda.</p></div></article>`;
      return;
    }

    container.innerHTML = state.news.map((item) => {
      const imgUrl = safeUrl(item.image);
      const linkUrl = safeUrl(item.link);
      return `
        <article class="news-card">
          ${imgUrl ? `<img class="news-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.title)}" loading="lazy">` : ""}
          <div class="news-body">
            <div class="news-meta">
              <span class="badge">${escapeHtml(item.category || "Novidade")}</span>
              ${item.date ? `<span class="news-date">${escapeHtml(item.date)}</span>` : ""}
            </div>
            <h3 class="news-title">${escapeHtml(item.title)}</h3>
            <p class="news-content">${escapeHtml(item.content)}</p>
            ${linkUrl ? `<a class="btn btn-outline-wine btn-sm" href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer">Ver publicação</a>` : ""}
          </div>
        </article>
      `;
    }).join("");
  }

  function renderAdminState() {
    document.getElementById("adminBanner").hidden = !isAdmin;
    const statusEl = document.getElementById("adminBannerStatusText");
    if (statusEl && isAdmin && !isSaving) {
      statusEl.textContent = adminEmail
        ? `Modo administrador ativo (${adminEmail})`
        : "Modo administrador ativo (salvo na nuvem — visível em todos os dispositivos)";
    }
    const footerAdminBtn = document.getElementById("btnFooterAdmin");
    if (footerAdminBtn) {
      footerAdminBtn.textContent = isAdmin ? "Abrir painel administrativo" : "Entrar como administrador";
    }
    document.querySelectorAll(".admin-only").forEach((el) => {
      el.hidden = !isAdmin;
    });
  }

  function renderAdminLists() {
    // Postagens
    const postsList = document.getElementById("adminPostsList");
    postsList.innerHTML = state.posts.length
      ? state.posts.map((p) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${escapeHtml(p.title)}</div>
              <div class="admin-item-sub">${escapeHtml([p.status, p.date, p.location].filter(Boolean).join(" · "))}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-edit-post="${escapeHtml(p.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-post="${escapeHtml(p.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhuma postagem cadastrada.</p>`;

    // Jogadores
    const playersList = document.getElementById("adminPlayersList");
    const sorted = getSortedPlayers();
    playersList.innerHTML = sorted.length
      ? sorted.map((p, idx) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${idx + 1}º ${escapeHtml(p.name)}</div>
              <div class="admin-item-sub">Rating: <strong>${Number(p.rating) || 0}</strong> · ${escapeHtml(p.category || "Absoluto")} · ID: ${escapeHtml(p.lbx || "—")}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-rating-delta="${escapeHtml(p.id)}|5">+5</button>
              <button type="button" class="mini-btn" data-rating-delta="${escapeHtml(p.id)}|-5">-5</button>
              <button type="button" class="mini-btn" data-edit-player="${escapeHtml(p.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-player="${escapeHtml(p.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhum jogador cadastrado ainda. Adicione ao lado ou importe uma lista.</p>`;

    // Torneios
    const tList = document.getElementById("adminTournamentsList");
    const selectEl = document.getElementById("participantTournamentSelect");
    const prevSelected = selectEl.value;

    tList.innerHTML = state.tournaments.length
      ? state.tournaments.map((t) => {
          const isApplied = Boolean(t.ratingApplied);
          const ratingShort = getTournamentRatingType(t) === "Blitz" ? "Blitz" : "Rápidas";
          const ratingLabel = isApplied ? `Rating de ${ratingShort} atualizado` : `Rating de ${ratingShort} pendente`;
          const ratingBtn = isApplied
            ? `<button type="button" class="mini-btn mini-btn-danger" data-tourn-remove-rating="${escapeHtml(t.id)}">Remover rating</button>`
            : `<button type="button" class="mini-btn" data-tourn-apply-rating="${escapeHtml(t.id)}">Atualizar rating</button>`;
          return `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${escapeHtml(t.title)}</div>
              <div class="admin-item-sub">${escapeHtml([t.date, `${(t.participants || []).length} participantes`, ratingLabel].filter(Boolean).join(" · "))}</div>
            </div>
            <div class="admin-item-actions">
              ${ratingBtn}
              <button type="button" class="mini-btn" data-edit-tournament="${escapeHtml(t.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-tournament="${escapeHtml(t.id)}">Excluir</button>
            </div>
          </div>
        `;
        }).join("")
      : `<p class="form-help">Nenhum torneio cadastrado.</p>`;

    selectEl.innerHTML = state.tournaments.map((t) =>
      `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`
    ).join("");
    if (prevSelected && state.tournaments.some((t) => t.id === prevSelected)) {
      selectEl.value = prevSelected;
    }

    renderAdminParticipants();
    renderAdminGames();
    renderAdminNews();
    fillSettingsForm();
  }

  function renderAdminNews() {
    const newsList = document.getElementById("adminNewsList");
    if (!newsList) return;
    newsList.innerHTML = state.news.length
      ? state.news.map((item) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${escapeHtml(item.title)}</div>
              <div class="admin-item-sub">${escapeHtml([item.category, item.date].filter(Boolean).join(" · "))}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-edit-news="${escapeHtml(item.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-news="${escapeHtml(item.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhuma publicação geral cadastrada.</p>`;
  }

  function renderAdminParticipants() {
    const selectEl = document.getElementById("participantTournamentSelect");
    const listEl = document.getElementById("adminParticipantsList");
    const tourn = state.tournaments.find((t) => t.id === selectEl.value);
    if (!tourn || !tourn.participants || !tourn.participants.length) {
      listEl.innerHTML = `<p class="form-help">Nenhum participante neste torneio ainda.</p>`;
      return;
    }

    const sorted = [...tourn.participants].sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));
    listEl.innerHTML = sorted.map((pt) => `
      <div class="admin-item">
        <div class="admin-item-info">
          <div class="admin-item-title">${escapeHtml(pt.pos)}º ${escapeHtml(pt.name)}</div>
          <div class="admin-item-sub">Pontos: ${escapeHtml(pt.points || "—")} · Rating: ${escapeHtml(pt.delta || "—")}</div>
        </div>
        <button type="button" class="mini-btn mini-btn-danger" data-del-part="${escapeHtml(tourn.id)}|${escapeHtml(pt.id)}">Remover</button>
      </div>
    `).join("");
  }

  let adminGameRound = 0;
  let adminGameKey = "";

  function getAdminSelectedTournament() {
    const selectEl = document.getElementById("gameTournamentSelect") || document.getElementById("participantTournamentSelect");
    if (!selectEl) return null;
    return state.tournaments.find((t) => t.id === selectEl.value) || null;
  }

  function updateAdminPgnCount() {
    const countEl = document.getElementById("gamePgnCount");
    const pgnInput = document.getElementById("gamePgnInput");
    if (!countEl || !pgnInput) return;
    const count = countPgnGames(pgnInput.value);
    if (!count) {
      countEl.hidden = true;
      countEl.textContent = "";
      return;
    }
    countEl.hidden = false;
    countEl.textContent = count === 1
      ? "1 PGN neste confronto."
      : `${count} PGNs neste confronto — cada um abre como uma partida selecionável no tabuleiro.`;
  }

  function loadAdminGameFields(tourn, key) {
    const urlInput = document.getElementById("gameUrlInput");
    const pgnInput = document.getElementById("gamePgnInput");
    if (!urlInput || !pgnInput) return;
    const saved = getTournamentGames(tourn)[key] || {};
    urlInput.value = saved.url || "";
    pgnInput.value = saved.pgn || "";
    updateAdminPgnCount();
  }

  function syncAdminGamePairings() {
    const tourn = getAdminSelectedTournament();
    const roundSel = document.getElementById("gameRoundSelect");
    const pairSel = document.getElementById("gamePairingSelect");
    const urlInput = document.getElementById("gameUrlInput");
    const pgnInput = document.getElementById("gamePgnInput");
    const fileInput = document.getElementById("gamePgnFileInput");
    const saveBtn = document.getElementById("btnSaveTournamentGame");
    const clearBtn = document.getElementById("btnClearTournamentGame");
    if (!roundSel || !pairSel || !urlInput || !pgnInput || !saveBtn) return;

    const roundNum = Number(roundSel.value) || 0;
    const parts = tourn && Array.isArray(tourn.participants) ? tourn.participants : [];
    const pairings = tourn && roundNum
      ? buildRoundPairings(parts, roundNum - 1, tourn).filter((p) => p.key)
      : [];

    pairSel.innerHTML = "";
    const hasPairings = pairings.length > 0;

    if (!hasPairings) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = tourn ? "Nenhuma partida com emparceiramento" : "Selecione um torneio";
      pairSel.appendChild(opt);
      pairSel.disabled = true;
      saveBtn.disabled = true;
      if (clearBtn) clearBtn.disabled = true;
      if (fileInput) fileInput.disabled = true;
      urlInput.disabled = true;
      pgnInput.disabled = true;
      urlInput.value = "";
      pgnInput.value = "";
      adminGameKey = "";
      updateAdminPgnCount();
      return;
    }

    pairings.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.key;
      opt.textContent = `${p.white} x ${p.black} — ${p.result}`;
      pairSel.appendChild(opt);
    });

    const chosen = pairings.some((p) => p.key === adminGameKey) ? adminGameKey : pairings[0].key;
    adminGameKey = chosen;
    pairSel.value = chosen;
    pairSel.disabled = false;
    saveBtn.disabled = false;
    if (clearBtn) clearBtn.disabled = false;
    if (fileInput) fileInput.disabled = false;
    urlInput.disabled = false;
    pgnInput.disabled = false;

    if (tourn) loadAdminGameFields(tourn, chosen);
  }

  function findPairingForPgn(tourn, parts, pgnText) {
    const reader = window.ApoxPgn;
    if (!reader || typeof reader.parsePgn !== "function") return null;
    let parsed;
    try {
      parsed = reader.parsePgn(pgnText);
    } catch {
      return null;
    }
    if (!parsed || !parsed.length) return null;

    const tags = parsed[0].tags || {};
    const pgnWhite = trfNormalizeKey(tags.White || "");
    const pgnBlack = trfNormalizeKey(tags.Black || "");
    if (!pgnWhite && !pgnBlack) return null;

    const stopWords = new Set(["de", "da", "do", "dos", "das", "e"]);
    const scoreName = (pgnKey, participantName) => {
      const partKey = trfNormalizeKey(participantName);
      if (!pgnKey || !partKey) return 0;
      if (pgnKey === partKey) return 4;
      const pgnTokens = pgnKey.split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !stopWords.has(t));
      const partTokens = partKey.split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !stopWords.has(t));
      const common = partTokens.filter((t) => pgnTokens.includes(t)).length;
      return common >= 2 ? Math.min(4, 1 + common) : 0;
    };

    const roundCount = getTournamentRoundCount(tourn, parts);
    const pgnRoundTag = String(tags.Round || "").replace(/\D/g, "");
    let best = null;

    for (let r = 1; r <= roundCount; r++) {
      const pairings = buildRoundPairings(parts, r - 1, tourn).filter((p) => p.key);
      for (const p of pairings) {
        const direct = scoreName(pgnWhite, p.white) + scoreName(pgnBlack, p.black);
        const reversed = scoreName(pgnWhite, p.black) + scoreName(pgnBlack, p.white);
        let score = Math.max(direct, reversed);
        if (score < 4) continue;
        if (pgnRoundTag && Number(pgnRoundTag) === r) score += 1;
        if (!best || score > best.score) {
          best = { round: r, key: p.key, score, white: p.white, black: p.black };
        }
      }
    }

    return best;
  }

  function renderAdminGames() {
    const tournSel = document.getElementById("gameTournamentSelect");
    if (tournSel) {
      const prev = tournSel.value;
      tournSel.innerHTML = state.tournaments.length
        ? state.tournaments.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml([t.title, t.date].filter(Boolean).join(" · "))}</option>`).join("")
        : `<option value="">Nenhum torneio cadastrado</option>`;
      if (prev && state.tournaments.some((t) => t.id === prev)) {
        tournSel.value = prev;
      } else if (state.tournaments.length) {
        tournSel.value = state.tournaments[0].id;
      }
      tournSel.disabled = !state.tournaments.length;
    }

    const tourn = getAdminSelectedTournament();
    const roundSel = document.getElementById("gameRoundSelect");
    const pairSel = document.getElementById("gamePairingSelect");
    const urlInput = document.getElementById("gameUrlInput");
    const pgnInput = document.getElementById("gamePgnInput");
    const fileInput = document.getElementById("gamePgnFileInput");
    const saveBtn = document.getElementById("btnSaveTournamentGame");
    const clearBtn = document.getElementById("btnClearTournamentGame");
    const listEl = document.getElementById("adminGamesList");
    if (!roundSel || !pairSel || !listEl) return;

    const parts = tourn && Array.isArray(tourn.participants) ? tourn.participants : [];
    const roundCount = tourn ? getTournamentRoundCount(tourn, parts) : 0;
    roundSel.innerHTML = "";

    if (!tourn || !roundCount) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Sem rodadas";
      roundSel.appendChild(opt);
      roundSel.disabled = true;
      syncAdminGamePairings();
      listEl.innerHTML = `<p class="form-help">${!tourn ? "Cadastre um torneio na aba Torneios e Participantes para vincular partidas." : "Importe o TRF16 com as rodadas na aba Torneios e Participantes para vincular partidas."}</p>`;
      return;
    }

    for (let r = 1; r <= roundCount; r++) {
      const opt = document.createElement("option");
      opt.value = String(r);
      opt.textContent = getTournamentRoundLabel(tourn, r);
      roundSel.appendChild(opt);
    }
    roundSel.disabled = false;

    if (!Number.isInteger(adminGameRound) || adminGameRound < 1 || adminGameRound > roundCount) {
      adminGameRound = 1;
    }
    roundSel.value = String(adminGameRound);
    syncAdminGamePairings();

    const games = getTournamentGames(tourn);
    const keys = Object.keys(games)
      .filter((key) => games[key] && typeof games[key] === "object" && (games[key].url || games[key].pgn))
      .sort((a, b) => {
        const pa = a.split("-").map(Number);
        const pb = b.split("-").map(Number);
        return (pa[0] - pb[0]) || (pa[1] - pb[1]) || (pa[2] - pb[2]);
      });

    if (!keys.length) {
      listEl.innerHTML = `<p class="form-help">Nenhuma partida vinculada neste torneio ainda.</p>`;
      return;
    }

    const pairingsByRound = new Map();
    listEl.innerHTML = keys.map((key) => {
      const saved = games[key];
      const roundNum = Math.max(1, Number(key.split("-")[0]) || 1);
      if (!pairingsByRound.has(roundNum)) {
        pairingsByRound.set(roundNum, buildRoundPairings(parts, roundNum - 1, tourn));
      }
      const pairing = pairingsByRound.get(roundNum).find((p) => p.key === key);
      const label = pairing ? `R${roundNum} · ${pairing.white} x ${pairing.black}` : `Rodada ${roundNum}`;
      const pgnCount = getGamePgnCount(saved);
      const tags = [
        pgnCount ? `<span class="game-tag">${pgnCount > 1 ? `PGN (${pgnCount})` : "PGN"}</span>` : "",
        saved.url ? `<span class="game-tag game-tag-link">Chess.com</span>` : ""
      ].filter(Boolean).join(" ");
      return `
        <div class="admin-item game-admin-item">
          <div class="admin-item-info">
            <div class="admin-item-title">${escapeHtml(label)}</div>
            <div class="admin-item-sub game-admin-sub">${tags}</div>
          </div>
          <div class="admin-item-actions">
            <button type="button" class="mini-btn" data-admin-game-edit="${escapeHtml(key)}">Editar</button>
            <button type="button" class="mini-btn mini-btn-danger" data-admin-game-del="${escapeHtml(key)}">Remover</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function fillSettingsForm() {
    const s = state.settings;
    document.getElementById("setClubFullName").value = s.clubFullName || "";
    document.getElementById("setTagline").value = s.tagline || "";
    document.getElementById("setDescription").value = s.description || "";
    document.getElementById("setInstagram").value = s.instagram || "";
    document.getElementById("setUpdatedAt").value = s.updatedAt || "";

    const email1El = document.getElementById("setAuthEmail1");
    const email2El = document.getElementById("setAuthEmail2");
    const email3El = document.getElementById("setAuthEmail3");
    if (email1El) email1El.value = authorizedEmails.email1 || "";
    if (email2El) email2El.value = authorizedEmails.email2 || "";
    if (email3El) email3El.value = authorizedEmails.email3 || "";

    const deliveryHelp = document.getElementById("emailDeliveryStatusHelp");
    if (deliveryHelp) {
      deliveryHelp.textContent = emailDeliveryConfigured
        ? "Envio real de e-mail ativo. Apenas os e-mails cadastrados abaixo podem receber códigos 2FA."
        : "Envio por e-mail aguardando configuração da chave RESEND_API_KEY no ambiente de publicação.";
    }
  }

  // Controle de modais e abas
  function showLoginStep(step) {
    const emailForm = document.getElementById("loginEmailForm");
    const codeForm = document.getElementById("loginCodeForm");
    const badge1 = document.getElementById("authStep1Badge");
    const badge2 = document.getElementById("authStep2Badge");
    const isStep2 = step === 2;

    emailForm.hidden = isStep2;
    codeForm.hidden = !isStep2;
    badge1.classList.toggle("active", !isStep2);
    badge2.classList.toggle("active", isStep2);
  }

  function openLoginModal() {
    pendingLoginEmail = "";
    document.getElementById("loginEmailError").hidden = true;
    document.getElementById("loginCodeError").hidden = true;
    document.getElementById("adminEmailInput").value = "";
    document.getElementById("adminCodeInput").value = "";
    showLoginStep(1);
    document.getElementById("loginModal").hidden = false;
    setTimeout(() => document.getElementById("adminEmailInput").focus(), 40);
  }

  function closeLoginModal() {
    document.getElementById("loginModal").hidden = true;
  }

  function openAdminModal(tabName = "posts") {
    document.getElementById("adminModal").hidden = false;
    switchTab(tabName);
    renderAdminLists();
  }

  function closeAdminModal() {
    document.getElementById("adminModal").hidden = true;
  }

  function switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.hidden = panel.id !== `tab-${tabName}`;
    });
  }

  function handleAdminEntry() {
    if (isAdmin) openAdminModal("posts");
    else openLoginModal();
  }

  function resetPostForm() {
    document.getElementById("postForm").reset();
    document.getElementById("postId").value = "";
    document.getElementById("postFormTitle").textContent = "Nova postagem / torneio";
  }

  function calculateCategoryFromBirthDate(birthDateStr) {
    const raw = String(birthDateStr || "").trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const birthYear = Number(match[1]);
    const currentYear = new Date().getFullYear();
    if (!birthYear || birthYear < 1900 || birthYear > currentYear) return null;
    const ageInYear = currentYear - birthYear;
    let category = "Absoluto";
    if (ageInYear <= 8) category = "Sub-8";
    else if (ageInYear <= 10) category = "Sub-10";
    else if (ageInYear <= 12) category = "Sub-12";
    else if (ageInYear <= 14) category = "Sub-14";
    else if (ageInYear <= 16) category = "Sub-16";
    else if (ageInYear <= 18) category = "Sub-18";
    return { category, ageInYear, currentYear };
  }

  function updateCategoryHintFromBirthDate(applySelect = true) {
    const birthInput = document.getElementById("playerBirthDate");
    const catSelect = document.getElementById("playerCategory");
    const hint = document.getElementById("playerCategoryHint");
    if (!birthInput || !catSelect || !hint) return;
    const info = calculateCategoryFromBirthDate(birthInput.value);
    if (!info) {
      hint.textContent = "Informe a data de nascimento para calcular a categoria automaticamente (padrão Sub-8 a Sub-18 / Absoluto).";
      return;
    }
    if (applySelect) {
      catSelect.value = info.category;
    }
    hint.textContent = `Categoria calculada automaticamente (${info.ageInYear} ${info.ageInYear === 1 ? "ano" : "anos"} em ${info.currentYear}): ${info.category}.`;
  }

  function resetPlayerForm() {
    document.getElementById("playerForm").reset();
    document.getElementById("playerId").value = "";
    document.getElementById("playerRating").value = "1500";
    document.getElementById("playerGames").value = "0";
    document.getElementById("playerFormTitle").textContent = "Adicionar jogador";
    const hint = document.getElementById("playerCategoryHint");
    if (hint) {
      hint.textContent = "Informe a data de nascimento para calcular a categoria automaticamente (padrão Sub-8 a Sub-18 / Absoluto).";
    }
  }

  function resetTournamentForm() {
    document.getElementById("tournamentForm").reset();
    document.getElementById("tournamentId").value = "";
    document.getElementById("tournamentFormTitle").textContent = "Novo torneio realizado";
  }

  function resetNewsForm() {
    document.getElementById("newsForm").reset();
    document.getElementById("newsId").value = "";
    document.getElementById("newsFormTitle").textContent = "Nova publicação no mural";
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function csvCell(val) {
    const str = String(val ?? "");
    return `"${str.replace(/"/g, '""')}"`;
  }

  // Eventos de UI
  document.getElementById("btnFooterAdmin").addEventListener("click", handleAdminEntry);
  document.getElementById("btnOpenAdminPanel").addEventListener("click", () => openAdminModal("posts"));
  document.getElementById("btnCloseLogin").addEventListener("click", closeLoginModal);
  document.getElementById("btnCancelLogin").addEventListener("click", closeLoginModal);
  document.getElementById("btnCancelLogin2").addEventListener("click", closeLoginModal);
  document.getElementById("btnCloseAdmin").addEventListener("click", closeAdminModal);

  document.getElementById("btnLogout").addEventListener("click", async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: authHeaders() });
    } catch {}
    isAdmin = false;
    authToken = "";
    adminEmail = "";
    sessionStorage.removeItem(TOKEN_KEY);
    closeAdminModal();
    renderAdminState();
    renderTournaments();
    showToast("Você saiu da área de administrador.");
  });

  document.querySelectorAll("[data-open-tab]").forEach((btn) => {
    btn.addEventListener("click", () => openAdminModal(btn.dataset.openTab));
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("loginModal").addEventListener("click", (e) => {
    if (e.target.id === "loginModal") closeLoginModal();
  });

  document.getElementById("adminModal").addEventListener("click", (e) => {
    if (e.target.id === "adminModal") closeAdminModal();
  });

  document.getElementById("rankingSearch").addEventListener("input", renderRanking);
  document.getElementById("rankingCategoryFilter").addEventListener("change", renderRanking);
  document.getElementById("participantTournamentSelect").addEventListener("change", renderAdminParticipants);

  // Login 2FA em duas etapas (E-mail autorizado + Código de 6 dígitos)
  async function requestLoginCode(email) {
    const emailErr = document.getElementById("loginEmailError");
    const codeErr = document.getElementById("loginCodeError");
    const btnReq = document.getElementById("btnRequestCode");
    const btnResend = document.getElementById("btnResendCode");
    emailErr.hidden = true;
    codeErr.hidden = true;
    btnReq.disabled = true;
    btnResend.disabled = true;
    btnReq.textContent = "Enviando...";

    try {
      const res = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        const targetErr = document.getElementById("loginCodeForm").hidden ? emailErr : codeErr;
        targetErr.textContent = json.error || "Não foi possível enviar o código.";
        targetErr.hidden = false;
        return;
      }

      pendingLoginEmail = email;
      document.getElementById("maskedEmailDisplay").textContent = json.emailMasked || email;

      document.getElementById("adminCodeInput").value = "";
      showLoginStep(2);
      setTimeout(() => document.getElementById("adminCodeInput").focus(), 40);
      showToast("Código de verificação enviado para seu e-mail.");
    } catch {
      emailErr.textContent = "Não foi possível conectar ao servidor agora.";
      emailErr.hidden = false;
    } finally {
      btnReq.disabled = false;
      btnResend.disabled = false;
      btnReq.textContent = "Enviar código";
    }
  }

  document.getElementById("loginEmailForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("adminEmailInput").value.trim();
    if (!email) return;
    await requestLoginCode(email);
  });

  document.getElementById("btnResendCode").addEventListener("click", async () => {
    if (!pendingLoginEmail) {
      showLoginStep(1);
      return;
    }
    await requestLoginCode(pendingLoginEmail);
  });

  document.getElementById("btnChangeEmail").addEventListener("click", () => {
    document.getElementById("loginCodeError").hidden = true;
    showLoginStep(1);
    setTimeout(() => document.getElementById("adminEmailInput").focus(), 40);
  });

  document.getElementById("loginCodeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const codeErr = document.getElementById("loginCodeError");
    const btnVerify = document.getElementById("btnVerifyCode");
    codeErr.hidden = true;

    const code = document.getElementById("adminCodeInput").value.replace(/\D/g, "").trim();
    if (code.length !== 6) {
      codeErr.textContent = "Digite o código completo de 6 dígitos.";
      codeErr.hidden = false;
      return;
    }

    btnVerify.disabled = true;
    btnVerify.textContent = "Verificando...";
    try {
      const res = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingLoginEmail, code })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.token) {
        codeErr.textContent = json.error || "Código inválido. Tente novamente.";
        codeErr.hidden = false;
        return;
      }

      authToken = json.token;
      isAdmin = true;
      adminEmail = json.email || pendingLoginEmail;
      if (json.authorizedEmails) {
        authorizedEmails = {
          email1: json.authorizedEmails.email1 || "",
          email2: json.authorizedEmails.email2 || "",
          email3: json.authorizedEmails.email3 || ""
        };
      }
      sessionStorage.setItem(TOKEN_KEY, authToken);
      closeLoginModal();
      renderAdminState();
      renderTournaments();
      openAdminModal("posts");
      showToast("Verificação concluída. Bem-vindo ao painel da APOX.");
    } catch {
      codeErr.textContent = "Não foi possível validar o código agora.";
      codeErr.hidden = false;
    } finally {
      btnVerify.disabled = false;
      btnVerify.textContent = "Confirmar e entrar";
    }
  });

  // CRUD Postagens
  document.getElementById("postForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("postId").value;
    const payload = {
      id: id || makeId("post"),
      title: document.getElementById("postTitle").value.trim(),
      status: document.getElementById("postStatus").value,
      date: document.getElementById("postDate").value.trim(),
      location: document.getElementById("postLocation").value.trim(),
      format: document.getElementById("postFormat").value.trim(),
      schedule: document.getElementById("postSchedule").value.trim(),
      fees: document.getElementById("postFees").value.trim(),
      deadline: document.getElementById("postDeadline").value.trim(),
      summary: document.getElementById("postSummary").value.trim(),
      link: document.getElementById("postLink").value.trim(),
      image: document.getElementById("postImage").value.trim()
    };

    if (id) {
      state.posts = state.posts.map((p) => (p.id === id ? payload : p));
    } else {
      state.posts.unshift(payload);
    }
    const ok = await saveToServer(id ? "Postagem atualizada na nuvem." : "Postagem publicada para todos os dispositivos.");
    if (ok) resetPostForm();
  });

  document.getElementById("btnResetPostForm").addEventListener("click", resetPostForm);

  document.getElementById("adminPostsList").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editPost;
    const delId = e.target.dataset.delPost;
    if (editId) {
      const p = state.posts.find((item) => item.id === editId);
      if (!p) return;
      document.getElementById("postId").value = p.id;
      document.getElementById("postTitle").value = p.title || "";
      document.getElementById("postStatus").value = p.status || "Aviso";
      document.getElementById("postDate").value = p.date || "";
      document.getElementById("postLocation").value = p.location || "";
      document.getElementById("postFormat").value = p.format || "";
      document.getElementById("postSchedule").value = p.schedule || "";
      document.getElementById("postFees").value = p.fees || "";
      document.getElementById("postDeadline").value = p.deadline || "";
      document.getElementById("postSummary").value = p.summary || "";
      document.getElementById("postLink").value = p.link || "";
      document.getElementById("postImage").value = p.image || "";
      document.getElementById("postFormTitle").textContent = "Editar postagem";
    } else if (delId) {
      state.posts = state.posts.filter((item) => item.id !== delId);
      await saveToServer("Postagem removida.");
    }
  });

  // Cálculo automático da categoria pela data de nascimento
  const playerBirthDateInput = document.getElementById("playerBirthDate");
  if (playerBirthDateInput) {
    playerBirthDateInput.addEventListener("change", () => updateCategoryHintFromBirthDate(true));
    playerBirthDateInput.addEventListener("input", () => updateCategoryHintFromBirthDate(true));
  }

  // CRUD Jogadores / Rating
  document.getElementById("playerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("playerId").value;
    const birthDate = document.getElementById("playerBirthDate").value.trim();
    const autoCat = calculateCategoryFromBirthDate(birthDate);
    const chosenCategory = document.getElementById("playerCategory").value;
    const category = autoCat && chosenCategory !== "Feminino" ? autoCat.category : chosenCategory;

    const payload = {
      id: id || makeId("player"),
      name: document.getElementById("playerName").value.trim(),
      birthDate,
      gender: document.getElementById("playerGender").value,
      cbx: document.getElementById("playerCbx").value.trim(),
      lbx: document.getElementById("playerLbx").value.trim(),
      phone: document.getElementById("playerPhone").value.trim(),
      category,
      rating: Number(document.getElementById("playerRating").value) || 1500,
      games: Number(document.getElementById("playerGames").value) || 0
    };

    if (id) {
      state.players = state.players.map((p) => (p.id === id ? payload : p));
    } else {
      state.players.push(payload);
    }
    const ok = await saveToServer(id ? "Jogador atualizado na nuvem." : "Jogador adicionado ao ranking global.");
    if (ok) resetPlayerForm();
  });

  document.getElementById("btnResetPlayerForm").addEventListener("click", resetPlayerForm);

  document.getElementById("btnBulkImportPlayers").addEventListener("click", async () => {
    const raw = document.getElementById("bulkPlayersInput").value.trim();
    if (!raw) return;
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    lines.forEach((line) => {
      const parts = line.split(/[;,]/).map((s) => s.trim());
      if (!parts[0]) return;
      state.players.push({
        id: makeId("player"),
        name: parts[0],
        lbx: parts[1] || "",
        rating: Number(parts[2]) || 1500,
        category: parts[3] || "Absoluto",
        games: Number(parts[4]) || 0
      });
      added++;
    });
    if (!added) return;
    const ok = await saveToServer(`${added} ${added === 1 ? "jogador importado" : "jogadores importados"} para o banco.`);
    if (ok) document.getElementById("bulkPlayersInput").value = "";
  });

  document.getElementById("adminPlayersList").addEventListener("click", async (e) => {
    const deltaRaw = e.target.dataset.ratingDelta;
    const editId = e.target.dataset.editPlayer;
    const delId = e.target.dataset.delPlayer;

    if (deltaRaw) {
      const [id, deltaStr] = deltaRaw.split("|");
      const delta = Number(deltaStr);
      state.players = state.players.map((p) =>
        p.id === id ? { ...p, rating: (Number(p.rating) || 0) + delta } : p
      );
      await saveToServer(`Rating ajustado (${delta > 0 ? "+" : ""}${delta}) na nuvem.`);
    } else if (editId) {
      const p = state.players.find((item) => item.id === editId);
      if (!p) return;
      document.getElementById("playerId").value = p.id;
      document.getElementById("playerName").value = p.name || "";
      document.getElementById("playerBirthDate").value = p.birthDate || "";
      document.getElementById("playerGender").value = p.gender || "";
      document.getElementById("playerCbx").value = p.cbx || "";
      document.getElementById("playerLbx").value = p.lbx || "";
      document.getElementById("playerPhone").value = p.phone || "";
      document.getElementById("playerCategory").value = p.category || "Absoluto";
      document.getElementById("playerRating").value = Number(p.rating) || 1500;
      document.getElementById("playerGames").value = Number(p.games) || 0;
      updateCategoryHintFromBirthDate(false);
      document.getElementById("playerFormTitle").textContent = "Editar jogador";
    } else if (delId) {
      state.players = state.players.filter((item) => item.id !== delId);
      await saveToServer("Jogador removido do ranking.");
    }
  });

  // CRUD Torneios e Participantes
  document.getElementById("tournamentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("tournamentId").value;
    const existing = state.tournaments.find((t) => t.id === id);
    const payload = {
      ...(existing || {}),
      id: id || makeId("tourn"),
      title: document.getElementById("tournamentTitle").value.trim(),
      date: document.getElementById("tournamentDate").value.trim(),
      format: document.getElementById("tournamentFormat").value.trim(),
      location: document.getElementById("tournamentLocation").value.trim(),
      ratingType: document.getElementById("tournamentRatingType").value || "Rápidas",
      summary: document.getElementById("tournamentSummary").value.trim(),
      participants: existing && Array.isArray(existing.participants) ? existing.participants : [],
      games: existing ? getTournamentGames(existing) : {}
    };

    if (id) {
      state.tournaments = state.tournaments.map((t) => (t.id === id ? payload : t));
    } else {
      state.tournaments.unshift(payload);
    }
    const ok = await saveToServer(id ? "Torneio atualizado na nuvem." : "Torneio salvo para todos os dispositivos.");
    if (ok) resetTournamentForm();
  });

  document.getElementById("btnResetTournamentForm").addEventListener("click", resetTournamentForm);

  document.getElementById("adminTournamentsList").addEventListener("click", async (e) => {
    const applyId = e.target.dataset.tournApplyRating;
    const removeId = e.target.dataset.tournRemoveRating;
    const editId = e.target.dataset.editTournament;
    const delId = e.target.dataset.delTournament;
    if (applyId) {
      await applyTournamentRating(applyId);
      return;
    }
    if (removeId) {
      await removeTournamentRating(removeId);
      return;
    }
    if (editId) {
      const t = state.tournaments.find((item) => item.id === editId);
      if (!t) return;
      document.getElementById("tournamentId").value = t.id;
      document.getElementById("tournamentTitle").value = t.title || "";
      document.getElementById("tournamentDate").value = t.date || "";
      document.getElementById("tournamentFormat").value = t.format || "";
      document.getElementById("tournamentLocation").value = t.location || "";
      document.getElementById("tournamentRatingType").value = getTournamentRatingType(t);
      document.getElementById("tournamentSummary").value = t.summary || "";
      document.getElementById("tournamentFormTitle").textContent = "Editar torneio";
      document.getElementById("participantTournamentSelect").value = t.id;
      renderAdminParticipants();
    } else if (delId) {
      state.tournaments = state.tournaments.filter((item) => item.id !== delId);
      await saveToServer("Torneio removido.");
    }
  });

  document.getElementById("btnAddParticipant").addEventListener("click", async () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const name = document.getElementById("partName").value.trim();
    if (!tournId || !name) {
      showToast("Selecione o torneio e informe o nome do participante.");
      return;
    }

    const participant = {
      id: makeId("part"),
      pos: Number(document.getElementById("partPos").value) || 1,
      name,
      points: document.getElementById("partPoints").value.trim(),
      delta: document.getElementById("partDelta").value.trim()
    };

    state.tournaments = state.tournaments.map((t) =>
      t.id === tournId
        ? { ...t, participants: [...(t.participants || []), participant] }
        : t
    );

    const ok = await saveToServer("Participante salvo no banco de dados.");
    if (ok) {
      document.getElementById("partName").value = "";
      document.getElementById("partPoints").value = "";
      document.getElementById("partDelta").value = "";
      document.getElementById("partPos").value = String(participant.pos + 1);
    }
  });

  // Colar classificação em lote
  document.getElementById("btnBulkImportParticipants").addEventListener("click", async () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const raw = document.getElementById("bulkParticipantsInput").value.trim();
    if (!tournId || !raw) {
      showToast("Selecione um torneio e cole as linhas da classificação.");
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const addedList = [];
    lines.forEach((line, idx) => {
      const parts = (line.includes(";") ? line.split(";") : line.split(",")).map((s) => s.trim());
      const name = parts[1] || parts[0];
      if (!name) return;
      const posNum = parts.length > 1 ? (Number(parts[0]) || idx + 1) : idx + 1;
      addedList.push({
        id: makeId("part"),
        pos: posNum,
        name,
        points: parts[2] || "",
        delta: parts[3] || ""
      });
    });

    if (!addedList.length) return;
    state.tournaments = state.tournaments.map((t) =>
      t.id === tournId
        ? { ...t, participants: [...(t.participants || []), ...addedList] }
        : t
    );
    const ok = await saveToServer(`${addedList.length} participantes importados e salvos na nuvem.`);
    if (ok) document.getElementById("bulkParticipantsInput").value = "";
  });

  document.getElementById("adminParticipantsList").addEventListener("click", async (e) => {
    const raw = e.target.dataset.delPart;
    if (!raw) return;
    const [tournId, partId] = raw.split("|");
    state.tournaments = state.tournaments.map((t) =>
      t.id === tournId
        ? { ...t, participants: (t.participants || []).filter((p) => p.id !== partId) }
        : t
    );
    await saveToServer("Participante removido.");
  });

  // Partidas dos torneios (PGN + link do Chess.com) — aba Análise de Partidas
  document.getElementById("gameTournamentSelect").addEventListener("change", () => {
    adminGameRound = 0;
    adminGameKey = "";
    renderAdminGames();
  });

  document.getElementById("gameRoundSelect").addEventListener("change", (e) => {
    adminGameRound = Number(e.target.value) || 1;
    adminGameKey = "";
    syncAdminGamePairings();
  });

  document.getElementById("gamePairingSelect").addEventListener("change", (e) => {
    adminGameKey = e.target.value;
    const tourn = getAdminSelectedTournament();
    if (tourn) loadAdminGameFields(tourn, adminGameKey);
  });

  document.getElementById("gamePgnInput").addEventListener("input", updateAdminPgnCount);

  document.getElementById("btnClearTournamentGame").addEventListener("click", () => {
    document.getElementById("gameUrlInput").value = "";
    document.getElementById("gamePgnInput").value = "";
    updateAdminPgnCount();
    document.getElementById("gameUrlInput").focus();
  });

  document.getElementById("gamePgnFileInput").addEventListener("change", (e) => {
    const input = e.target;
    const files = Array.from(input.files || []);
    if (!files.length) return;

    const readFile = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || "").trim());
      reader.onerror = () => reject(new Error("Falha ao ler o arquivo."));
      reader.readAsText(file);
    });

    Promise.all(files.map(readFile)).then((texts) => {
      const validTexts = texts.filter(Boolean);
      const pgnInput = document.getElementById("gamePgnInput");
      const tourn = getAdminSelectedTournament();
      if (!tourn) {
        showToast("Selecione um torneio primeiro.");
        input.value = "";
        return;
      }
      if (!validTexts.length) {
        showToast("Nenhum PGN encontrado nos arquivos selecionados.");
        input.value = "";
        return;
      }

      const appendText = (text) => {
        const current = pgnInput.value.trim();
        pgnInput.value = current ? `${current}\n\n${text}` : text;
        updateAdminPgnCount();
      };

      const parts = Array.isArray(tourn.participants) ? tourn.participants : [];
      const matches = validTexts.map((text) => findPairingForPgn(tourn, parts, text));
      const firstMatch = matches.find(Boolean);
      const samePairing = Boolean(firstMatch) && matches.every((m) => m && m.key === firstMatch.key);
      const addedLabel = validTexts.length === 1 ? "PGN adicionado" : `${validTexts.length} PGNs adicionados`;

      if (samePairing) {
        const pairSel = document.getElementById("gamePairingSelect");
        const roundSel = document.getElementById("gameRoundSelect");
        const alreadySelected = adminGameKey === firstMatch.key && pairSel && pairSel.value === firstMatch.key;
        if (!alreadySelected) {
          adminGameRound = firstMatch.round;
          adminGameKey = firstMatch.key;
          if (roundSel) roundSel.value = String(firstMatch.round);
          syncAdminGamePairings();
        }
        appendText(validTexts.join("\n\n"));
        showToast(`${addedLabel}: ${getTournamentRoundLabel(tourn, firstMatch.round)} · ${firstMatch.white} x ${firstMatch.black}. Clique em Salvar partida.`);
      } else {
        appendText(validTexts.join("\n\n"));
        showToast(`${addedLabel} ao campo. Selecione a rodada e a partida corretas e clique em Salvar partida.`);
      }
      input.value = "";
    }).catch(() => {
      showToast("Não foi possível abrir um dos arquivos PGN.");
      input.value = "";
    });
  });

  document.getElementById("btnSaveTournamentGame").addEventListener("click", async () => {
    const tourn = getAdminSelectedTournament();
    const pairSel = document.getElementById("gamePairingSelect");
    const key = pairSel ? pairSel.value : "";
    if (!tourn || !key) {
      showToast("Selecione uma rodada e uma partida com emparceiramento.");
      return;
    }

    const rawUrl = document.getElementById("gameUrlInput").value.trim();
    const url = normalizeChessComUrl(rawUrl);
    if (url === null) {
      showToast("Informe um link válido do Chess.com (ex.: https://www.chess.com/game/live/123456).");
      return;
    }

    const pgnText = document.getElementById("gamePgnInput").value.trim();
    if (!url && !pgnText) {
      showToast("Informe o link do Chess.com ou o PGN da partida.");
      return;
    }

    if (pgnText) {
      const reader = window.ApoxPgn;
      let parsed = [];
      try {
        parsed = reader && typeof reader.parsePgn === "function" ? reader.parsePgn(pgnText) : [];
      } catch {}
      const readable = (Array.isArray(parsed) ? parsed : []).filter((raw) => {
        try {
          const built = reader && typeof reader.buildGame === "function" ? reader.buildGame(raw, 0) : null;
          return Boolean(built && built.moves.length);
        } catch {
          return false;
        }
      });
      if (!readable.length) {
        showToast("Não foi possível ler o PGN. Confira se o texto contém os lances da partida.");
        return;
      }
      if (parsed.length > readable.length) {
        showToast(`${readable.length} de ${parsed.length} PGNs têm lances legíveis; os demais serão ignorados na análise.`);
      }
    }

    const games = {
      ...getTournamentGames(tourn),
      [key]: { url, pgn: pgnText, updatedAt: new Date().toISOString() }
    };
    adminGameRound = Math.max(1, Math.trunc(Number(String(key).split("-")[0]) || 1));
    state.tournaments = state.tournaments.map((t) => (t.id === tourn.id ? { ...t, games } : t));
    adminGameKey = key;
    await saveToServer("Partida vinculada ao torneio e disponível para análise.");
  });

  document.getElementById("adminGamesList").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-admin-game-edit]");
    const delBtn = e.target.closest("[data-admin-game-del]");
    const tourn = getAdminSelectedTournament();
    if (!tourn) return;

    if (editBtn) {
      const key = editBtn.getAttribute("data-admin-game-edit");
      adminGameRound = Math.max(1, Math.trunc(Number(String(key).split("-")[0]) || 1));
      adminGameKey = key;
      renderAdminGames();
      const editor = document.getElementById("gameEditor");
      if (editor && typeof editor.scrollIntoView === "function") {
        editor.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    } else if (delBtn) {
      const key = delBtn.getAttribute("data-admin-game-del");
      if (!window.confirm("Remover o link/PGN vinculado a esta partida? O emparceiramento do torneio continua igual.")) return;
      const games = { ...getTournamentGames(tourn) };
      delete games[key];
      state.tournaments = state.tournaments.map((t) => (t.id === tourn.id ? { ...t, games } : t));
      adminGameKey = "";
      await saveToServer("Partida removida do torneio.");
    }
  });

  // Exportar / Importar informações específicas de torneios
  document.getElementById("btnExportTournamentsJson").addEventListener("click", () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      club: state.settings.clubFullName,
      tournaments: state.tournaments
    };
    downloadFile("apox-torneios.json", JSON.stringify(payload, null, 2), "application/json");
    showToast("Arquivo apox-torneios.json exportado.");
  });

  document.getElementById("btnExportTournamentCsv").addEventListener("click", () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) {
      showToast("Selecione um torneio primeiro.");
      return;
    }
    const header = ["Posicao", "Jogador", "Pontos", "Variacao Rating"];
    const rows = (tourn.participants || [])
      .slice()
      .sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999))
      .map((p) => [p.pos, p.name, p.points || "", p.delta || ""].map(csvCell).join(";"));
    const csv = "\uFEFF" + [header.join(";"), ...rows].join("\r\n");
    const slug = (tourn.title || "torneio").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    downloadFile(`apox-${slug || "torneio"}.csv`, csv, "text/csv;charset=utf-8");
    showToast("Classificação exportada em CSV.");
  });

  document.getElementById("importTournamentsInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed)
          ? parsed
          : (Array.isArray(parsed?.tournaments) ? parsed.tournaments : []);
        if (!list.length) {
          showToast("Nenhum torneio válido encontrado no arquivo.");
          return;
        }
        const normalized = list.map((t) => ({
          ...t,
          id: t.id || makeId("tourn"),
          title: String(t.title || "Torneio importado").trim(),
          date: String(t.date || "").trim(),
          location: String(t.location || "").trim(),
          format: String(t.format || "").trim(),
          summary: String(t.summary || "").trim(),
          ratingType: getTournamentRatingType(t),
          games: t.games && typeof t.games === "object" && !Array.isArray(t.games) ? t.games : {},
          participants: Array.isArray(t.participants)
            ? t.participants.map((p, i) => ({
                ...p,
                id: p.id || makeId("part"),
                pos: Number(p.pos) || i + 1,
                name: String(p.name || "").trim(),
                points: String(p.points || "").trim(),
                delta: String(p.delta || "").trim()
              })).filter((p) => p.name)
            : []
        }));

        // Atualiza torneios com mesmo ID ou adiciona novos no início
        const byId = new Map(state.tournaments.map((t) => [t.id, t]));
        normalized.forEach((t) => byId.set(t.id, t));
        state.tournaments = [...byId.values()];
        await saveToServer(`${normalized.length} ${normalized.length === 1 ? "torneio importado" : "torneios importados"} para o banco.`);
      } catch {
        showToast("Não foi possível ler o arquivo JSON de torneios.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // Exportar / Importar FIDE Krause TRF16 (Swiss-Manager) em .trf / .txt
  function trfNormalizeKey(name) {
    return String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function trfCleanText(value, maxLen) {
    const clean = String(value || "")
      .replace(/[\r\n\t]+/g, " ")
      .trim();
    return typeof maxLen === "number" ? clean.slice(0, maxLen) : clean;
  }

  function trfPadLeft(value, len) {
    return trfCleanText(value, len).padStart(len, " ");
  }

  function trfPadRight(value, len) {
    return trfCleanText(value, len).padEnd(len, " ");
  }

  function trfFormatPoints(raw) {
    const normalized = String(raw || "").trim().replace(",", ".");
    const num = Number(normalized);
    if (Number.isFinite(num)) return num.toFixed(1);
    return "0.0";
  }

  function exportTournamentToTrf16(tourn) {
    const playerByName = new Map(
      (state.players || []).map((p) => [trfNormalizeKey(p.name), p])
    );

    const participants = (tourn.participants || [])
      .slice()
      .sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));

    const ratedCount = participants.reduce((acc, p) => {
      const clubPlayer = playerByName.get(trfNormalizeKey(p.name));
      const rating = Number(p.rating || clubPlayer?.rating || 0);
      return acc + (rating > 0 ? 1 : 0);
    }, 0);

    const lines = [
      `012 ${trfCleanText(tourn.title || "Torneio APOX")}`,
      `022 ${trfCleanText(tourn.location || "Apodi/RN")}`,
      "032 BRA",
      `042 ${trfCleanText(tourn.date || "")}`,
      `062 ${participants.length}`,
      `072 ${ratedCount}`,
      `092 ${trfCleanText(tourn.format || "Individual: Swiss-System")}`,
      `122 ${trfCleanText(tourn.format || "10+5")}`
    ];

    participants.forEach((p, idx) => {
      const clubPlayer = playerByName.get(trfNormalizeKey(p.name));
      const rankNum = Number(p.pos) || idx + 1;
      const startRank = String(idx + 1);
      const sex = " ";
      const title = "   ";
      const name = trfPadRight(p.name || "", 33);
      const rawRating = Number(p.rating || clubPlayer?.rating || 0);
      const rating = rawRating > 0 ? trfPadLeft(String(Math.round(rawRating)), 4) : "    ";
      const fed = "BRA";
      const idNo = trfPadLeft(p.idNo || clubPlayer?.lbxId || "", 11);
      const birthDate = trfPadRight(p.birthDate || "", 10);
      const points = trfPadLeft(trfFormatPoints(p.points), 4);
      const rank = trfPadLeft(String(rankNum), 4);

      lines.push(
        `001 ${trfPadLeft(startRank, 4)} ${sex}${title} ${name} ${rating} ${fed} ${idNo} ${birthDate} ${points} ${rank}`
      );
    });

    return lines.join("\r\n") + "\r\n";
  }

  function parseTrf16(text) {
    const rawLines = String(text || "")
      .replace(/^\uFEFF/, "")
      .split(/\r\n|\n|\r/);

    const meta = {
      title: "",
      city: "",
      fed: "",
      startDate: "",
      endDate: "",
      type: "",
      arbiter: "",
      timeControl: "",
      roundsCount: 0
    };

    const participants = [];
    let hasTrfCode = false;
    let totalPairedSlots = 0;

    for (const line of rawLines) {
      if (!line || line.length < 3) continue;
      const code = line.slice(0, 3);
      const value = line.length > 4 ? line.slice(4).trim() : "";

      if (code === "012") {
        meta.title = value;
        hasTrfCode = true;
      } else if (code === "022") {
        meta.city = value;
        hasTrfCode = true;
      } else if (code === "032") {
        meta.fed = value;
        hasTrfCode = true;
      } else if (code === "042") {
        meta.startDate = value;
        hasTrfCode = true;
      } else if (code === "052") {
        meta.endDate = value;
        hasTrfCode = true;
      } else if (code === "092") {
        meta.type = value;
        hasTrfCode = true;
      } else if (code === "102") {
        meta.arbiter = value;
        hasTrfCode = true;
      } else if (code === "122") {
        meta.timeControl = value;
        hasTrfCode = true;
      } else if (code === "001") {
        hasTrfCode = true;
        const startRankStr = line.slice(4, 8).trim();
        const name = line.slice(14, 47).trim();
        if (!name) continue;

        const ratingStr = line.slice(48, 52).trim();
        const idNo = line.slice(57, 68).trim();
        const birthDate = line.slice(69, 79).trim();
        const pointsRaw = line.slice(80, 84).trim().replace(",", ".");
        const rankStr = line.slice(85, 89).trim();

        const startRank = Number(startRankStr);
        const rank = Number(rankStr);
        const pos = Number.isFinite(rank) && rank > 0
          ? rank
          : (Number.isFinite(startRank) && startRank > 0 ? startRank : participants.length + 1);

        const pointsNum = Number(pointsRaw);
        const points = pointsRaw !== "" && Number.isFinite(pointsNum)
          ? pointsNum.toFixed(1)
          : pointsRaw;

        const rounds = [];
        if (line.length > 91) {
          const roundsChunk = line.slice(91);
          for (let offset = 0; offset + 8 <= roundsChunk.length; offset += 10) {
            const block = roundsChunk.slice(offset, offset + 10);
            const opp = block.slice(0, 4).trim();
            const color = block.slice(5, 6).trim();
            const res = block.slice(7, 8).trim();
            if (!opp && !res) {
              rounds.push(null);
            } else {
              rounds.push({ opp, color, res });
              if (opp && opp !== "0000" && opp !== "0") {
                totalPairedSlots += 1;
              }
            }
          }
          // Remove trailing empty slots
          while (rounds.length && !rounds[rounds.length - 1]) {
            rounds.pop();
          }
          if (rounds.length > meta.roundsCount) {
            meta.roundsCount = rounds.length;
          }
        }

        participants.push({
          id: makeId("part"),
          pos,
          startRank: Number.isFinite(startRank) && startRank > 0 ? startRank : participants.length + 1,
          name,
          points,
          delta: "",
          rating: Number.isFinite(Number(ratingStr)) && Number(ratingStr) > 0 ? ratingStr : "",
          idNo: idNo || "",
          birthDate: birthDate || "",
          rounds
        });
      }
    }

    if (!hasTrfCode) {
      throw new Error("Arquivo não parece estar no formato FIDE Krause TRF16 (códigos 001/012 não encontrados).");
    }

    participants.sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));

    const formatParts = [meta.type, meta.timeControl].filter(Boolean);
    const dateLabel = meta.startDate && meta.endDate && meta.endDate !== meta.startDate
      ? `${meta.startDate} a ${meta.endDate}`
      : (meta.startDate || meta.endDate || "");
    const playedGames = Math.floor(totalPairedSlots / 2);
    const ratingType = inferRatingTypeFromFormat(formatParts.join(" · ")) || "Rápidas";

    return {
      title: meta.title || "Torneio importado (TRF16)",
      date: dateLabel,
      location: meta.city || "",
      format: formatParts.join(" · ") || "Sistema Suíço",
      ratingType,
      arbiter: meta.arbiter || "",
      roundsCount: meta.roundsCount || 0,
      playedGames,
      summary: `Importado de arquivo FIDE Krause TRF16 (Swiss-Manager) com ${participants.length} ${participants.length === 1 ? "jogador" : "jogadores"}.`,
      participants
    };
  }

  /* ------------------------------------------------------------------ */
  /* Importação de chaves eliminatórias (mata-mata) em .txt             */
  /* ------------------------------------------------------------------ */

  function looksLikeKnockoutText(text) {
    const t = String(text || "");
    const hasRounds = /^\s*RODADA\s+\d+\s*[-\u2013\u2014:]/im.test(t) || /^\s*FASE\s+PRELIMINAR/im.test(t);
    const hasMarker = /\bFORMATO\s*:\s*ELIMINAT/i.test(t) || /ELIMINAT[OÓ]RI/i.test(t) || /MATA[-\s]?MATA/i.test(t);
    return hasRounds && hasMarker;
  }

  const KNOCKOUT_ACCENT_FIX = {
    classificacao: "classificação",
    edicao: "edição",
    eliminacao: "eliminação",
    classificacoes: "classificações",
    rapidas: "rápidas"
  };

  function knockoutTitleCase(text) {
    const small = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "em", "para"]);
    return String(text || "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map((word, idx) => {
        if (/^\(?\d+[\d,+/:-]*\)?$/.test(word)) return word;
        const clean = word.replace(/^[("']+/, "");
        const fixedWord = KNOCKOUT_ACCENT_FIX[clean] ? word.replace(clean, KNOCKOUT_ACCENT_FIX[clean]) : word;
        if (idx > 0 && small.has(clean)) return fixedWord;
        return fixedWord.replace(/^([("']*)([a-zà-ú])/, (m, pre, ch) => pre + ch.toUpperCase());
      })
      .join(" ");
  }

  function knockoutEventTitle(headerLines) {
    const lines = (headerLines || []).map((l) => String(l || "").trim()).filter(Boolean);
    if (!lines.length) return "";
    const firstParts = lines[0].split(/\s+-\s+/);
    let event = "";
    if (firstParts.length >= 2) {
      const head = firstParts[0].trim();
      const rest = firstParts.slice(1).join(" - ");
      const headLabel = head.length <= 12 && head === head.toUpperCase() ? head : knockoutTitleCase(head);
      event = `${headLabel} - ${knockoutTitleCase(rest)}`;
    } else {
      event = knockoutTitleCase(lines[0]);
    }
    let edition = "";
    if (lines[1]) {
      edition = lines[1]
        .replace(/^(\d+)\s*[ao]\b/i, "$1\u00AA")
        .replace(/\s+-\s+/g, " \u00B7 ");
      edition = knockoutTitleCase(edition);
    }
    return [event, edition].filter(Boolean).join(" \u2014 ");
  }

  const KNOCKOUT_SCORE_TOKEN_RE = /^(?:\d+(?:[.,]\d+)?|[-\u2013\u2014\u2713\u2714+*]|s\/\s*placar|w\.?\s*o\.?)$/i;

  function normalizeKnockoutScoreToken(token) {
    const raw = String(token || "").trim();
    if (!raw) return "";
    if (/^s\/\s*placar$/i.test(raw)) return "s/placar";
    if (/^[\u2013\u2014]$/.test(raw)) return "-";
    if (/^[\u2714]$/.test(raw)) return "\u2713";
    if (/^w\.?\s*o\.?$/i.test(raw)) return "W.O.";
    return raw;
  }

  function parseKnockoutMatchLine(line) {
    const raw = String(line || "").trim();
    if (!raw) return null;
    const sep = raw.search(/\s+x\s+/i);
    if (sep < 0) return null;
    const leftRaw = raw.slice(0, sep).trim();
    const rightRaw = raw.slice(sep).replace(/^\s+x\s+/i, "").trim();
    if (!leftRaw || !rightRaw) return null;

    const parseSide = (text, scoreFirst) => {
      // Aceita "Nome   2" (colunas alinhadas) e "Nome 2" (espaço simples)
      const tokens = text.trim().split(/\s+/).filter(Boolean);
      if (tokens.length >= 2) {
        if (scoreFirst && KNOCKOUT_SCORE_TOKEN_RE.test(tokens[0])) {
          return { name: tokens.slice(1).join(" ").trim(), score: normalizeKnockoutScoreToken(tokens[0]) };
        }
        const last = tokens[tokens.length - 1];
        if (!scoreFirst && KNOCKOUT_SCORE_TOKEN_RE.test(last)) {
          return { name: tokens.slice(0, -1).join(" ").trim(), score: normalizeKnockoutScoreToken(last) };
        }
      }
      return { name: text.trim(), score: "" };
    };

    const white = parseSide(leftRaw, false);
    const black = parseSide(rightRaw, true);
    if (!white.name || !black.name) return null;
    return {
      white: white.name,
      black: black.name,
      whiteScore: white.score,
      blackScore: black.score,
      result: "",
      winner: ""
    };
  }

  function parseKnockoutText(text) {
    const rawLines = String(text || "").replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).map((l) => l.replace(/\s+$/, ""));
    const isSeparator = (l) => /^[=\-_*~]{6,}$/.test(l.trim());

    let champion = "";
    let headerPhase = true;
    const headerLines = [];
    const sections = [];
    let current = null;

    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed || isSeparator(trimmed)) continue;

      const champMatch = trimmed.match(/^CAMPE[AÃ]O\s*:\s*(.+)$/i);
      if (champMatch) {
        if (!champion) champion = champMatch[1].replace(/[.;]+$/, "").trim();
        current = null;
        continue;
      }
      if (/^FORMATO\s*:/i.test(trimmed)) continue;
      if (/^OBSERVA[CÇ][AÃ]O\b/i.test(trimmed) || /^NOTAS\s+DE\b/i.test(trimmed)) {
        headerPhase = false;
        current = null;
        continue;
      }

      const roundMatch = trimmed.match(/^(RODADA\s+(\d+)|FASE\s+PRELIMINAR\w*)\s*(?:[-\u2013\u2014:]\s*(.+))?$/i);
      if (roundMatch) {
        headerPhase = false;
        const isPrelim = /^FASE/i.test(roundMatch[1]);
        const num = roundMatch[2] ? Number(roundMatch[2]) : 0;
        current = {
          label: isPrelim ? "Fase preliminar" : `Rodada ${num}`,
          stage: roundMatch[3] ? knockoutTitleCase(roundMatch[3]) : "",
          preliminary: isPrelim,
          qualified: [],
          matches: []
        };
        sections.push(current);
        continue;
      }

      if (!current) {
        if (headerPhase && headerLines.length < 2) headerLines.push(trimmed);
        continue;
      }

      const qualifiedMatch = trimmed.match(/^Classificad[oa]\s*:\s*(.+)$/i);
      if (qualifiedMatch) {
        current.qualified.push(qualifiedMatch[1].trim());
        continue;
      }

      const match = parseKnockoutMatchLine(line);
      if (match) current.matches.push(match);
    }

    const rounds = sections.filter((s) => s.matches.length);
    if (!rounds.length) {
      throw new Error("Não foi possível encontrar as partidas da chave eliminatória no arquivo.");
    }

    const roundNames = rounds.map((r) => new Set(
      r.matches
        .flatMap((m) => [m.white, m.black])
        .filter((n) => !isKnockoutPlaceholderName(n))
        .map((n) => trfNormalizeKey(n))
    ));

    rounds.forEach((round, ri) => {
      const nextNames = ri + 1 < rounds.length ? roundNames[ri + 1] : null;
      const isLast = ri === rounds.length - 1;
      const qualifiedSet = new Set((round.qualified || []).map((n) => trfNormalizeKey(n)));
      round.matches.forEach((m) => {
        const wKey = trfNormalizeKey(m.white);
        const bKey = trfNormalizeKey(m.black);
        const wReal = !isKnockoutPlaceholderName(m.white);
        const bReal = !isKnockoutPlaceholderName(m.black);

        if (nextNames) {
          const wNext = wReal && nextNames.has(wKey);
          const bNext = bReal && nextNames.has(bKey);
          if (wNext && !bNext) m.winner = "white";
          else if (bNext && !wNext) m.winner = "black";
        }
        if (!m.winner && qualifiedSet.size) {
          if (qualifiedSet.has(wKey) && !qualifiedSet.has(bKey)) m.winner = "white";
          else if (qualifiedSet.has(bKey) && !qualifiedSet.has(wKey)) m.winner = "black";
        }
        if (!m.winner && isLast && champion) {
          const cKey = trfNormalizeKey(champion);
          if (cKey === wKey && cKey !== bKey) m.winner = "white";
          else if (cKey === bKey && cKey !== wKey) m.winner = "black";
        }
        if (!m.winner) {
          const ws = parseKnockoutScore(m.whiteScore);
          const bs = parseKnockoutScore(m.blackScore);
          if (ws !== null && bs !== null && ws !== bs) {
            m.winner = ws > bs ? "white" : "black";
          } else if (m.whiteScore === "\u2713" && m.blackScore === "-") {
            m.winner = "white";
          } else if (m.blackScore === "\u2713" && m.whiteScore === "-") {
            m.winner = "black";
          }
        }
        m.result = formatKnockoutResult({ ...m, result: "" });
      });
    });

    let finalChampion = champion;
    if (!finalChampion) {
      const lastRound = rounds[rounds.length - 1];
      const lastMatch = lastRound.matches[0];
      if (lastMatch && lastMatch.winner) {
        finalChampion = lastMatch.winner === "white" ? lastMatch.white : lastMatch.black;
      }
    }

    // Participantes e classificação final derivados da chave
    const stats = new Map();
    const ensureStat = (name) => {
      const key = trfNormalizeKey(name);
      if (!stats.has(key)) stats.set(key, { name: String(name || "").trim(), wins: 0, eliminatedIn: -1 });
      return stats.get(key);
    };
    rounds.forEach((round, ri) => {
      round.matches.forEach((m) => {
        const wReal = !isKnockoutPlaceholderName(m.white);
        const bReal = !isKnockoutPlaceholderName(m.black);
        if (wReal) ensureStat(m.white);
        if (bReal) ensureStat(m.black);
        if (!m.winner) return;
        const winName = m.winner === "white" ? m.white : m.black;
        const loseName = m.winner === "white" ? m.black : m.white;
        if (!isKnockoutPlaceholderName(winName)) ensureStat(winName).wins += 1;
        if (!isKnockoutPlaceholderName(loseName)) {
          const st = ensureStat(loseName);
          st.eliminatedIn = Math.max(st.eliminatedIn, ri + 1);
        }
      });
    });
    if (finalChampion) ensureStat(finalChampion).eliminatedIn = rounds.length + 1;

    const champKey = trfNormalizeKey(finalChampion);
    const allStats = [...stats.values()];
    allStats.sort((a, b) => {
      const aChamp = trfNormalizeKey(a.name) === champKey ? 1 : 0;
      const bChamp = trfNormalizeKey(b.name) === champKey ? 1 : 0;
      if (aChamp !== bChamp) return bChamp - aChamp;
      if (a.eliminatedIn !== b.eliminatedIn) return b.eliminatedIn - a.eliminatedIn;
      if (a.wins !== b.wins) return b.wins - a.wins;
      return a.name.localeCompare(b.name, "pt-BR");
    });

    const championStat = finalChampion ? stats.get(trfNormalizeKey(finalChampion)) : null;
    if (championStat) finalChampion = championStat.name;

    const participants = allStats.map((st, idx) => ({
      id: makeId("part"),
      pos: idx + 1,
      startRank: idx + 1,
      name: st.name,
      points: String(st.wins),
      delta: "",
      rating: "",
      idNo: "",
      birthDate: "",
      rounds: []
    }));

    const editionLine = headerLines[1] || "";
    const headerText = headerLines.join(" ") + " " + editionLine;
    const rhythmMatch = headerText.match(/\((\d{1,3}\s*\+\s*\d{1,3})\)/) || headerText.match(/(\d{1,3}\s*\+\s*\d{1,3})/);
    const rhythm = rhythmMatch ? rhythmMatch[1].replace(/\s+/g, "") : "";
    const ratingType = inferRatingTypeFromFormat(headerText) || "Rápidas";
    const formatParts = ["Eliminatória (mata-mata)", headerText.toLowerCase().includes("blitz") ? "Blitz" : "", rhythm].filter(Boolean);
    const format = formatParts.join(" \u00B7 ");
    const location = /\bonline\b/i.test(headerText) ? "Online" : "";
    const playedGames = rounds.reduce((sum, r) => sum + r.matches.filter((m) => {
      const ws = parseKnockoutScore(m.whiteScore);
      const bs = parseKnockoutScore(m.blackScore);
      return ws !== null && bs !== null;
    }).length, 0);

    return {
      title: knockoutEventTitle(headerLines) || "Torneio eliminatório (mata-mata)",
      date: "",
      location,
      format,
      ratingType,
      arbiter: "",
      roundsCount: rounds.length,
      playedGames,
      summary: `Torneio eliminatório (mata-mata) com ${participants.length} ${participants.length === 1 ? "jogador" : "jogadores"}${finalChampion ? `. Campeão: ${finalChampion}.` : "."}`,
      participants,
      knockout: {
        champion: finalChampion || "",
        rounds,
        updatedAt: new Date().toISOString()
      }
    };
  }

  document.getElementById("btnExportTournamentTrf16").addEventListener("click", () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) {
      showToast("Selecione um torneio primeiro.");
      return;
    }
    const trfContent = exportTournamentToTrf16(tourn);
    const slug = (tourn.title || "torneio").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    downloadFile(`apox-${slug || "torneio"}-trf16.txt`, trfContent, "text/plain;charset=utf-8");
    showToast("Arquivo FIDE Krause TRF16 (.txt) exportado.");
  });

  // Modal "Quem é quem" (vincular ou cadastrar jogadores do torneio no clube)
  let pendingWhoIsWho = null;

  function convertTrfBirthDateToIso(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const ymd = s.match(/^(\d{4})[./](\d{2})[./](\d{2})$/);
    if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
    const dmy = s.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    return "";
  }

  function findMatchingClubPlayerForParticipant(part) {
    if (part.playerId) {
      const byId = (state.players || []).find((pl) => pl.id === part.playerId);
      if (byId) return byId;
    }
    const nameKey = trfNormalizeKey(part.name);
    if (nameKey) {
      const byName = (state.players || []).find((pl) => trfNormalizeKey(pl.name) === nameKey);
      if (byName) return byName;
    }
    const idNo = String(part.idNo || "").trim();
    if (idNo) {
      const byLbx = (state.players || []).find(
        (pl) => (pl.lbx && String(pl.lbx).trim() === idNo) || (pl.cbx && String(pl.cbx).trim() === idNo)
      );
      if (byLbx) return byLbx;
    }
    return null;
  }

  function updateWiwSummary() {
    const help = document.getElementById("wiwSummaryHelp");
    const listEl = document.getElementById("wiwList");
    if (!help || !listEl) return;
    const selects = [...listEl.querySelectorAll(".wiw-select")];
    const matched = selects.filter((s) => s.value !== "__skip__" && s.value !== "__new__").length;
    const toCreate = selects.filter((s) => s.value === "__new__").length;
    const skipped = selects.filter((s) => s.value === "__skip__").length;
    help.textContent = `${matched} vinculados · ${toCreate} para cadastrar · ${skipped} de fora`;
  }

  function closeWhoIsWhoModal() {
    pendingWhoIsWho = null;
    const modal = document.getElementById("whoIsWhoModal");
    if (modal) modal.hidden = true;
  }

  function openWhoIsWhoModal(tournamentData, mode = "import", existingTournamentId = null) {
    pendingWhoIsWho = { tournamentData, mode, existingTournamentId };
    document.getElementById("wiwArbiter").value = tournamentData.arbiter || "";
    document.getElementById("wiwFormat").value = tournamentData.format || "";

    const listEl = document.getElementById("wiwList");
    const sortedPlayers = (state.players || []).slice().sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
    const playerOptionsHtml = sortedPlayers.map((pl) => {
      const prefix = pl.lbx ? `${pl.lbx} · ` : "";
      return `<option value="${escapeHtml(pl.id)}">${escapeHtml(prefix + pl.name)}</option>`;
    }).join("");

    const parts = Array.isArray(tournamentData.participants) ? tournamentData.participants : [];
    if (!parts.length) {
      listEl.innerHTML = `<p class="form-help">Este torneio ainda não possui participantes cadastrados.</p>`;
    } else {
      listEl.innerHTML = parts.map((p, idx) => {
        const match = findMatchingClubPlayerForParticipant(p);
        const defaultVal = match ? match.id : "__skip__";
        const metaLine = [
          p.pos ? `${p.pos}º` : "",
          p.points ? `${p.points} pts` : "",
          p.rating ? `Rating ${p.rating}` : ""
        ].filter(Boolean).join(", ");
        return `
          <div class="wiw-row">
            <div class="wiw-info">
              <strong>${escapeHtml(p.name)}</strong>
              <span>${escapeHtml(metaLine || "Sem pontuação registrada")}</span>
            </div>
            <select class="wiw-select" data-wiw-idx="${idx}" data-default="${escapeHtml(defaultVal)}">
              <option value="__skip__">De fora (não cadastrar)</option>
              <option value="__new__">Cadastrar novo</option>
              ${playerOptionsHtml}
            </select>
          </div>
        `;
      }).join("");

      listEl.querySelectorAll(".wiw-select").forEach((sel) => {
        sel.value = sel.getAttribute("data-default") || "__skip__";
        sel.classList.toggle("is-new", sel.value === "__new__");
        sel.addEventListener("change", () => {
          sel.classList.toggle("is-new", sel.value === "__new__");
          updateWiwSummary();
        });
      });
    }

    updateWiwSummary();
    document.getElementById("whoIsWhoModal").hidden = false;
  }

  document.getElementById("btnCloseWhoIsWho").addEventListener("click", closeWhoIsWhoModal);
  document.getElementById("btnCancelWhoIsWho").addEventListener("click", closeWhoIsWhoModal);

  document.getElementById("btnWiwRegisterAllUnmatched").addEventListener("click", () => {
    const listEl = document.getElementById("wiwList");
    listEl.querySelectorAll(".wiw-select").forEach((sel) => {
      if (sel.value === "__skip__") {
        sel.value = "__new__";
        sel.classList.add("is-new");
      }
    });
    updateWiwSummary();
  });

  document.getElementById("btnSaveWhoIsWho").addEventListener("click", async () => {
    if (!pendingWhoIsWho) return;
    const { tournamentData, mode, existingTournamentId } = pendingWhoIsWho;
    const arbiter = document.getElementById("wiwArbiter").value.trim();
    const format = document.getElementById("wiwFormat").value.trim();

    const listEl = document.getElementById("wiwList");
    const selects = [...listEl.querySelectorAll(".wiw-select")];
    const parts = (tournamentData.participants || []).map((p) => ({ ...p }));
    let addedPlayers = 0;

    selects.forEach((sel) => {
      const idx = Number(sel.getAttribute("data-wiw-idx"));
      const p = parts[idx];
      if (!p) return;
      const choice = sel.value;

      if (choice === "__new__") {
        const existingByName = (state.players || []).find(
          (pl) => trfNormalizeKey(pl.name) === trfNormalizeKey(p.name)
        );
        if (existingByName) {
          p.playerId = existingByName.id;
        } else {
          const isoBirth = convertTrfBirthDateToIso(p.birthDate);
          const autoCat = calculateCategoryFromBirthDate(isoBirth);
          const newId = makeId("player");
          const rawRating = Number(p.rating || 0);
          state.players.push({
            id: newId,
            name: String(p.name || "").trim(),
            birthDate: isoBirth,
            gender: "",
            cbx: "",
            lbx: String(p.idNo || "").trim(),
            phone: "",
            category: autoCat ? autoCat.category : "Absoluto",
            rating: Number.isFinite(rawRating) && rawRating > 0 ? Math.round(rawRating) : 1500,
            games: Array.isArray(p.rounds) ? p.rounds.filter(Boolean).length : 0
          });
          p.playerId = newId;
          addedPlayers += 1;
        }
      } else if (choice && choice !== "__skip__") {
        p.playerId = choice;
      }
    });

    const updatedTourn = {
      ...tournamentData,
      arbiter: arbiter || tournamentData.arbiter || "",
      format: format || tournamentData.format || "",
      participants: parts
    };

    let targetId = existingTournamentId;
    if (mode === "existing" && existingTournamentId) {
      state.tournaments = state.tournaments.map((t) =>
        t.id === existingTournamentId ? { ...t, ...updatedTourn } : t
      );
    } else {
      const existingIndex = state.tournaments.findIndex(
        (t) => trfNormalizeKey(t.title) === trfNormalizeKey(updatedTourn.title)
      );
      if (existingIndex !== -1) {
        targetId = state.tournaments[existingIndex].id;
        state.tournaments[existingIndex] = {
          ...state.tournaments[existingIndex],
          ...updatedTourn,
          date: updatedTourn.date || state.tournaments[existingIndex].date,
          location: updatedTourn.location || state.tournaments[existingIndex].location,
          format: updatedTourn.format || state.tournaments[existingIndex].format,
          arbiter: updatedTourn.arbiter || state.tournaments[existingIndex].arbiter || "",
          roundsCount: updatedTourn.roundsCount || state.tournaments[existingIndex].roundsCount || 0,
          playedGames: updatedTourn.playedGames || state.tournaments[existingIndex].playedGames || 0
        };
      } else {
        targetId = makeId("tourn");
        state.tournaments.unshift({
          id: targetId,
          ...updatedTourn
        });
      }
    }

    const extraMsg = addedPlayers > 0
      ? ` e ${addedPlayers} ${addedPlayers === 1 ? "novo jogador cadastrado" : "novos jogadores cadastrados"} no ranking`
      : "";
    const ok = await saveToServer(`Torneio "${updatedTourn.title}" salvo${extraMsg}.`);
    if (ok) {
      closeWhoIsWhoModal();
      const selectEl = document.getElementById("participantTournamentSelect");
      if (selectEl && targetId) {
        selectEl.value = targetId;
        renderAdminParticipants();
      }
    }
  });

  document.getElementById("btnOpenWhoIsWho").addEventListener("click", () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) {
      showToast("Selecione um torneio primeiro.");
      return;
    }
    if (!Array.isArray(tourn.participants) || !tourn.participants.length) {
      showToast("Adicione ou importe participantes neste torneio primeiro.");
      return;
    }
    openWhoIsWhoModal(tourn, "existing", tourn.id);
  });

  document.getElementById("importTrf16Input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const buffer = reader.result;
        let text = new TextDecoder("utf-8").decode(buffer);
        if (text.includes("\uFFFD")) {
          text = new TextDecoder("windows-1252").decode(buffer);
        }

        const isKnockout = looksLikeKnockoutText(text);
        const imported = isKnockout ? parseKnockoutText(text) : parseTrf16(text);
        if (!imported.participants.length && !imported.title) {
          showToast(isKnockout
            ? "Nenhuma partida de mata-mata encontrada no arquivo."
            : "Nenhum dado de torneio válido encontrado no arquivo TRF16.");
          return;
        }

        openWhoIsWhoModal(imported, "import", null);
      } catch (err) {
        showToast(err.message || "Não foi possível ler o arquivo TRF16 (.trf / .txt).");
      }
      e.target.value = "";
    };
    reader.readAsArrayBuffer(file);
  });

  // CRUD Mural / Postagens Gerais
  document.getElementById("newsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("newsId").value;
    const payload = {
      id: id || makeId("news"),
      title: document.getElementById("newsTitle").value.trim(),
      category: document.getElementById("newsCategory").value,
      date: document.getElementById("newsDate").value.trim(),
      content: document.getElementById("newsContent").value.trim(),
      image: document.getElementById("newsImage").value.trim(),
      link: document.getElementById("newsLink").value.trim()
    };

    if (id) {
      state.news = state.news.map((item) => (item.id === id ? payload : item));
    } else {
      state.news.unshift(payload);
    }
    const ok = await saveToServer(id ? "Publicação do mural atualizada." : "Publicação adicionada ao mural.");
    if (ok) resetNewsForm();
  });

  document.getElementById("btnResetNewsForm").addEventListener("click", resetNewsForm);

  document.getElementById("adminNewsList").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editNews;
    const delId = e.target.dataset.delNews;
    if (editId) {
      const item = state.news.find((n) => n.id === editId);
      if (!item) return;
      document.getElementById("newsId").value = item.id;
      document.getElementById("newsTitle").value = item.title || "";
      document.getElementById("newsCategory").value = item.category || "Novidade";
      document.getElementById("newsDate").value = item.date || "";
      document.getElementById("newsContent").value = item.content || "";
      document.getElementById("newsImage").value = item.image || "";
      document.getElementById("newsLink").value = item.link || "";
      document.getElementById("newsFormTitle").textContent = "Editar publicação no mural";
    } else if (delId) {
      state.news = state.news.filter((n) => n.id !== delId);
      await saveToServer("Publicação removida do mural.");
    }
  });

  // Configurações e Backup completo
  document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    state.settings = {
      clubFullName: document.getElementById("setClubFullName").value.trim() || DEFAULT_DATA.settings.clubFullName,
      tagline: document.getElementById("setTagline").value.trim() || DEFAULT_DATA.settings.tagline,
      description: document.getElementById("setDescription").value.trim() || DEFAULT_DATA.settings.description,
      instagram: document.getElementById("setInstagram").value.trim() || DEFAULT_DATA.settings.instagram,
      updatedAt: document.getElementById("setUpdatedAt").value.trim() || DEFAULT_DATA.settings.updatedAt
    };

    const email1 = document.getElementById("setAuthEmail1").value.trim();
    const email2 = document.getElementById("setAuthEmail2").value.trim();
    const email3 = document.getElementById("setAuthEmail3").value.trim();
    if (email1) {
      try {
        const emRes = await fetch("/api/auth/emails", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ email1, email2, email3 })
        });
        const emJson = await emRes.json().catch(() => ({}));
        if (!emRes.ok) {
          showToast(emJson.error || "Não foi possível atualizar os e-mails autorizados.");
          return;
        }
        if (emJson.authorizedEmails) {
          authorizedEmails = {
            email1: emJson.authorizedEmails.email1 || "",
            email2: emJson.authorizedEmails.email2 || "",
            email3: emJson.authorizedEmails.email3 || ""
          };
        }
      } catch {
        showToast("Erro ao atualizar os e-mails autorizados no servidor.");
        return;
      }
    }

    await saveToServer("Configurações e e-mails 2FA salvos na nuvem.");
  });

  document.getElementById("btnExportJson").addEventListener("click", () => {
    downloadFile("apox-backup.json", JSON.stringify(state, null, 2), "application/json");
    showToast("Backup completo exportado.");
  });

  document.getElementById("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const imported = JSON.parse(String(reader.result));
        if (!imported || typeof imported !== "object") throw new Error("Inválido");
        state = {
          settings: { ...DEFAULT_DATA.settings, ...(imported.settings || {}) },
          posts: Array.isArray(imported.posts) ? imported.posts : [],
          players: Array.isArray(imported.players) ? imported.players : [],
          tournaments: Array.isArray(imported.tournaments) ? imported.tournaments : [],
          news: Array.isArray(imported.news) ? imported.news : []
        };
        await saveToServer("Backup completo restaurado no banco de dados.");
      } catch {
        showToast("Não foi possível ler o arquivo JSON.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.getElementById("btnResetDefaults").addEventListener("click", async () => {
    if (!window.confirm("Tem certeza que deseja restaurar os dados iniciais no banco de dados?")) return;
    try {
      const res = await fetch("/api/data/reset", { method: "POST", headers: authHeaders() });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Erro ao restaurar dados.");
      state = json.data || clone(DEFAULT_DATA);
      renderAll();
      showToast("Dados iniciais restaurados no banco.");
    } catch (err) {
      showToast(err.message || "Falha ao restaurar dados iniciais.");
    }
  });

  loadFromServer();
})();
