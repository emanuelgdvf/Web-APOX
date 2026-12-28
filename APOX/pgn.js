/* APOX — Leitor de PGN e tabuleiro para análise de partidas (ex.: Chess.com) */
(function (root) {
  "use strict";

  const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const FILES = "abcdefgh";
  const KNIGHT_OFFSETS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KING_OFFSETS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const PROMOTIONS = ["q", "r", "b", "n"];
  // Glifos preenchidos para as duas cores; a cor de cada peça é aplicada via CSS
  const PIECE_GLYPHS = {
    K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟",
    k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟"
  };

  /* ------------------------------------------------------------------ */
  /* Motor de xadrez (regras completas, sem dependências)                */
  /* ------------------------------------------------------------------ */

  function colorOf(piece) {
    return piece === piece.toUpperCase() ? "w" : "b";
  }

  function opposite(color) {
    return color === "w" ? "b" : "w";
  }

  function sqToAlg(sq) {
    return FILES[sq & 7] + (8 - (sq >> 3));
  }

  function algToSq(alg) {
    if (!/^[a-h][1-8]$/.test(alg)) return null;
    return (8 - Number(alg[1])) * 8 + FILES.indexOf(alg[0]);
  }

  function cloneState(state) {
    return {
      board: state.board.slice(),
      turn: state.turn,
      castling: { ...state.castling },
      ep: state.ep,
      halfmove: state.halfmove,
      fullmove: state.fullmove
    };
  }

  function parseFen(fen) {
    if (typeof fen !== "string") return null;
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split("/");
    if (rows.length !== 8) return null;

    const board = new Array(64).fill(null);
    let sq = 0;
    for (const row of rows) {
      for (const ch of row) {
        if (/[1-8]/.test(ch)) {
          sq += Number(ch);
        } else if (/[prnbqkPRNBQK]/.test(ch)) {
          if (sq >= 64) return null;
          board[sq++] = ch;
        } else {
          return null;
        }
      }
    }
    if (sq !== 64) return null;
    if (!board.includes("K") || !board.includes("k")) return null;

    const rights = parts[2] || "-";
    const epSq = parts[3] && parts[3] !== "-" ? algToSq(parts[3]) : null;
    return {
      board,
      turn: parts[1] === "b" ? "b" : "w",
      castling: {
        K: rights.includes("K"),
        Q: rights.includes("Q"),
        k: rights.includes("k"),
        q: rights.includes("q")
      },
      ep: epSq,
      halfmove: Number.isFinite(parseInt(parts[4], 10)) ? parseInt(parts[4], 10) : 0,
      fullmove: Number.isFinite(parseInt(parts[5], 10)) ? parseInt(parts[5], 10) : 1
    };
  }

  function findKing(state, color) {
    return state.board.indexOf(color === "w" ? "K" : "k");
  }

  function isSquareAttacked(state, sq, byColor) {
    const board = state.board;
    const r = sq >> 3;
    const c = sq & 7;

    // Peões
    const pawnRow = byColor === "w" ? r + 1 : r - 1;
    const pawn = byColor === "w" ? "P" : "p";
    if (pawnRow >= 0 && pawnRow < 8) {
      if (c - 1 >= 0 && board[pawnRow * 8 + c - 1] === pawn) return true;
      if (c + 1 < 8 && board[pawnRow * 8 + c + 1] === pawn) return true;
    }

    // Cavalos
    const knight = byColor === "w" ? "N" : "n";
    for (const [dr, dc] of KNIGHT_OFFSETS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === knight) return true;
    }

    // Rei
    const king = byColor === "w" ? "K" : "k";
    for (const [dr, dc] of KING_OFFSETS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === king) return true;
    }

    // Deslizantes (torres, bispos e damas)
    const rook = byColor === "w" ? "R" : "r";
    const bishop = byColor === "w" ? "B" : "b";
    const queen = byColor === "w" ? "Q" : "q";

    for (const [dr, dc] of ROOK_DIRS) {
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const piece = board[nr * 8 + nc];
        if (piece) {
          if (piece === rook || piece === queen) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    for (const [dr, dc] of BISHOP_DIRS) {
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const piece = board[nr * 8 + nc];
        if (piece) {
          if (piece === bishop || piece === queen) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    return false;
  }

  function isInCheck(state, color) {
    const kingSq = findKing(state, color);
    if (kingSq < 0) return false;
    return isSquareAttacked(state, kingSq, opposite(color));
  }

  function generatePseudoMoves(state, color) {
    const board = state.board;
    const moves = [];
    const enemy = opposite(color);

    function push(from, to, extra) {
      const piece = board[from];
      moves.push({
        from,
        to,
        piece,
        color,
        captured: board[to] || null,
        promotion: null,
        castle: null,
        enPassant: false,
        double: false,
        ...(extra || {})
      });
    }

    for (let from = 0; from < 64; from++) {
      const piece = board[from];
      if (!piece || colorOf(piece) !== color) continue;

      const type = piece.toLowerCase();
      const r = from >> 3;
      const c = from & 7;

      if (type === "p") {
        const dir = color === "w" ? -1 : 1;
        const startRow = color === "w" ? 6 : 1;
        const promoRow = color === "w" ? 0 : 7;
        const oneRow = r + dir;

        if (oneRow >= 0 && oneRow < 8) {
          const oneSq = oneRow * 8 + c;
          if (!board[oneSq]) {
            if (oneRow === promoRow) {
              for (const promo of PROMOTIONS) push(from, oneSq, { promotion: promo });
            } else {
              push(from, oneSq);
              const twoRow = r + dir * 2;
              if (r === startRow && !board[twoRow * 8 + c]) {
                push(from, twoRow * 8 + c, { double: true });
              }
            }
          }

          for (const dc of [-1, 1]) {
            const nc = c + dc;
            if (nc < 0 || nc >= 8) continue;
            const to = oneRow * 8 + nc;
            const target = board[to];
            if (target && colorOf(target) === enemy) {
              if (oneRow === promoRow) {
                for (const promo of PROMOTIONS) push(from, to, { promotion: promo });
              } else {
                push(from, to);
              }
            } else if (!target && state.ep === to) {
              const capSq = r * 8 + nc;
              const capPiece = board[capSq];
              if (capPiece && capPiece.toLowerCase() === "p" && colorOf(capPiece) === enemy) {
                moves.push({
                  from,
                  to,
                  piece,
                  color,
                  captured: capPiece,
                  promotion: null,
                  castle: null,
                  enPassant: true,
                  double: false
                });
              }
            }
          }
        }
        continue;
      }

      if (type === "n" || type === "k") {
        const offsets = type === "n" ? KNIGHT_OFFSETS : KING_OFFSETS;
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
          const to = nr * 8 + nc;
          const target = board[to];
          if (!target || colorOf(target) === enemy) push(from, to);
        }

        if (type === "k") {
          const home = color === "w" ? 60 : 4;
          const rookChar = color === "w" ? "R" : "r";
          const castling = state.castling;
          if (from === home) {
            const kingSideRight = color === "w" ? castling.K : castling.k;
            const queenSideRight = color === "w" ? castling.Q : castling.q;
            const rowBase = (color === "w" ? 7 : 0) * 8;
            const safe = (to) => !isSquareAttacked(state, to, enemy);

            if (
              kingSideRight &&
              board[rowBase + 7] === rookChar &&
              !board[rowBase + 5] &&
              !board[rowBase + 6] &&
              safe(rowBase + 4) &&
              safe(rowBase + 5) &&
              safe(rowBase + 6)
            ) {
              moves.push({
                from, to: rowBase + 6, piece, color, captured: null,
                promotion: null, castle: "K", enPassant: false, double: false
              });
            }

            if (
              queenSideRight &&
              board[rowBase] === rookChar &&
              !board[rowBase + 1] &&
              !board[rowBase + 2] &&
              !board[rowBase + 3] &&
              safe(rowBase + 4) &&
              safe(rowBase + 3) &&
              safe(rowBase + 2)
            ) {
              moves.push({
                from, to: rowBase + 2, piece, color, captured: null,
                promotion: null, castle: "Q", enPassant: false, double: false
              });
            }
          }
        }
        continue;
      }

      const dirs = type === "r" ? ROOK_DIRS : type === "b" ? BISHOP_DIRS : ROOK_DIRS.concat(BISHOP_DIRS);
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const to = nr * 8 + nc;
          const target = board[to];
          if (!target) {
            push(from, to);
          } else {
            if (colorOf(target) === enemy) push(from, to);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    }

    return moves;
  }

  function applyMove(state, move) {
    const next = cloneState(state);
    const board = next.board;
    const piece = board[move.from];
    const color = colorOf(piece);
    const type = piece.toLowerCase();

    board[move.from] = null;

    if (move.enPassant) {
      const capSq = move.to + (color === "w" ? 8 : -8);
      board[capSq] = null;
    }

    let placed = piece;
    if (move.promotion) {
      placed = color === "w" ? move.promotion.toUpperCase() : move.promotion.toLowerCase();
    }
    board[move.to] = placed;

    if (move.castle) {
      const base = (color === "w" ? 7 : 0) * 8;
      if (move.castle === "K") {
        board[base + 5] = board[base + 7];
        board[base + 7] = null;
      } else {
        board[base + 3] = board[base];
        board[base] = null;
      }
    }

    // Direitos de roque
    if (type === "k") {
      if (color === "w") {
        next.castling.K = false;
        next.castling.Q = false;
      } else {
        next.castling.k = false;
        next.castling.q = false;
      }
    }
    if (move.from === 63 || move.to === 63) next.castling.K = false;
    if (move.from === 56 || move.to === 56) next.castling.Q = false;
    if (move.from === 7 || move.to === 7) next.castling.k = false;
    if (move.from === 0 || move.to === 0) next.castling.q = false;

    // Casa de en passant
    if (move.double) {
      next.ep = color === "w" ? move.from - 8 : move.from + 8;
    } else {
      next.ep = null;
    }

    // Contadores
    if (type === "p" || move.captured) {
      next.halfmove = 0;
    } else {
      next.halfmove += 1;
    }
    if (color === "b") next.fullmove += 1;
    next.turn = opposite(color);

    return next;
  }

  function getLegalMoves(state) {
    const pseudo = generatePseudoMoves(state, state.turn);
    const legal = [];
    for (const move of pseudo) {
      const next = applyMove(state, move);
      if (!isInCheck(next, state.turn)) legal.push(move);
    }
    return legal;
  }

  function computeSan(state, move, legalMoves, nextState) {
    const type = move.piece.toLowerCase();
    let san;

    if (move.castle) {
      san = move.castle === "K" ? "O-O" : "O-O-O";
    } else if (type === "p") {
      if (move.captured) {
        san = FILES[move.from & 7] + "x" + sqToAlg(move.to);
      } else {
        san = sqToAlg(move.to);
      }
      if (move.promotion) san += "=" + move.promotion.toUpperCase();
    } else {
      let disambiguation = "";
      const rivals = legalMoves.filter((other) =>
        other !== move &&
        other.piece.toLowerCase() === type &&
        other.to === move.to &&
        other.from !== move.from
      );
      if (rivals.length) {
        const sameFile = rivals.some((other) => (other.from & 7) === (move.from & 7));
        const sameRank = rivals.some((other) => (other.from >> 3) === (move.from >> 3));
        if (!sameFile) disambiguation = FILES[move.from & 7];
        else if (!sameRank) disambiguation = String(8 - (move.from >> 3));
        else disambiguation = sqToAlg(move.from);
      }
      san = type.toUpperCase() + disambiguation + (move.captured ? "x" : "") + sqToAlg(move.to);
    }

    const opponent = opposite(move.color);
    if (isInCheck(nextState, opponent)) {
      const replies = getLegalMoves(nextState);
      san += replies.length === 0 ? "#" : "+";
    }

    move.san = san;
    return san;
  }

  function normalizeSanToken(token) {
    let t = String(token || "").trim();
    t = t.replace(/\$\d+/g, "");
    t = t.replace(/e\.p\.?$/i, "");
    // remove sufixos de xeque/mate e anotações (!, ?, !!, ??, !?, ?!)
    let prev;
    do {
      prev = t;
      t = t.replace(/[!?]+$/g, "").replace(/[+#]+$/g, "");
    } while (t !== prev);

    if (/^[O0]-[O0]-[O0]$/i.test(t)) return "O-O-O";
    if (/^[O0]-[O0]$/i.test(t)) return "O-O";
    t = t.replace(/=([qrbn])$/i, (_, p) => "=" + p.toUpperCase());
    return t;
  }

  function findMove(state, token) {
    const legal = getLegalMoves(state);
    const wanted = normalizeSanToken(token);
    if (!wanted) return null;

    for (const move of legal) {
      const next = applyMove(state, move);
      const san = computeSan(state, move, legal, next);
      if (normalizeSanToken(san) === wanted) return { move, next };
    }

    // Fallback para notação UCI (ex.: e2e4, e7e8q)
    const uci = String(token).trim().toLowerCase().match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
    if (uci) {
      const from = algToSq(uci[1]);
      const to = algToSq(uci[2]);
      const promo = uci[3] || null;
      for (const move of legal) {
        if (move.from === from && move.to === to && (move.promotion || null) === promo) {
          const next = applyMove(state, move);
          computeSan(state, move, legal, next);
          return { move, next };
        }
      }
    }

    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Parser de PGN (múltiplas partidas, comentários Chess.com, variações) */
  /* ------------------------------------------------------------------ */

  function stripMovetext(text) {
    let s = String(text || "");
    s = s.replace(/\{[^}]*\}/g, " ");
    s = s.replace(/;[^\n\r]*/g, " ");
    let prev;
    do {
      prev = s;
      s = s.replace(/\([^()]*\)/g, " ");
    } while (s !== prev);
    return s.replace(/\$\d+/g, " ");
  }

  function tokenizeMovetext(movetext) {
    const clean = stripMovetext(movetext);
    const tokens = [];
    let result = "";

    for (const raw of clean.split(/\s+/)) {
      if (!raw) continue;
      let token = raw.replace(/^\d+\.{1,3}/, "").replace(/^\.{1,3}/, "").replace(/\$\d+/g, "").replace(/e\.p\.?$/i, "");
      if (!token) continue;
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) {
        result = token;
        break;
      }
      if (/^\d+\.+$/.test(token)) continue;
      tokens.push(token);
    }

    return { tokens, result };
  }

  function parsePgn(text) {
    const normalized = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
    if (!normalized) return [];

    const lines = normalized.split("\n");
    const games = [];
    let current = { tags: {}, movetext: "" };
    let mode = "start"; // "start" | "tags" | "moves"
    let lastWasResult = false;

    const finishGame = () => {
      const parsed = tokenizeMovetext(current.movetext);
      const hasContent = Object.keys(current.tags).length > 0 || parsed.tokens.length > 0;
      if (hasContent) {
        games.push({
          tags: current.tags,
          tokens: parsed.tokens,
          result: parsed.result || current.tags.Result || "*"
        });
      }
      current = { tags: {}, movetext: "" };
      mode = "start";
      lastWasResult = false;
    };

    for (const line of lines) {
      const trimmed = line.trim();
      const tagMatch = trimmed.match(/^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/);

      if (tagMatch) {
        if (mode === "moves" && (current.movetext.trim() || Object.keys(current.tags).length)) {
          finishGame();
        }
        current.tags[tagMatch[1]] = tagMatch[2].replace(/\\"/g, '"').replace(/\\\\/g, "\\");
        mode = "tags";
        lastWasResult = false;
        continue;
      }

      if (!trimmed) {
        if (mode === "moves") current.movetext += "\n";
        continue;
      }

      // Texto novo depois de um resultado indica outra partida sem tags
      if (mode === "moves" && lastWasResult) finishGame();

      mode = "moves";
      current.movetext += trimmed + "\n";

      const tail = stripMovetext(current.movetext).replace(/[!?+#]+/g, "").trim();
      lastWasResult = /(?:^|\s)(?:1-0|0-1|1\/2-1\/2|\*)$/.test(tail);
    }

    finishGame();
    return games;
  }

  function buildGame(raw, index) {
    const tags = raw.tags || {};
    const startFen = tags.FEN || START_FEN;
    let state = parseFen(startFen) || parseFen(START_FEN);
    const moves = [];
    const states = [state];
    let stoppedAt = "";

    for (const token of raw.tokens || []) {
      const found = findMove(state, token);
      if (!found) {
        stoppedAt = token;
        break;
      }
      const record = {
        ...found.move,
        san: found.move.san,
        number: state.fullmove,
        color: state.turn
      };
      moves.push(record);
      state = found.next;
      states.push(state);
    }

    const result = raw.result || tags.Result || "*";
    const white = tags.White || "Brancas";
    const black = tags.Black || "Pretas";
    return {
      index: index || 0,
      tags,
      moves,
      states,
      startFen: parseFen(startFen) ? startFen : START_FEN,
      result,
      stoppedAt,
      white,
      black,
      event: tags.Event || "",
      site: tags.Site || "",
      date: tags.Date || tags.UTCDate || "",
      round: tags.Round || "",
      eco: tags.ECO || "",
      opening: tags.Opening || "",
      timeControl: tags.TimeControl || ""
    };
  }

  /* ------------------------------------------------------------------ */
  /* Componentes reutilizáveis do tabuleiro e da lista de lances         */
  /* ------------------------------------------------------------------ */

  function escapeText(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHttpUrl(url) {
    const trimmed = String(url || "").trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : "";
  }

  function isChessComUrl(url) {
    try {
      const parsed = new URL(url);
      return /(^|\.)chess\.com$/i.test(parsed.hostname);
    } catch {
      return false;
    }
  }

  function renderBoardPosition(boardEl, state, lastMove, flipped) {
    if (!boardEl || !state) return;
    boardEl.innerHTML = "";
    boardEl.classList.toggle("pgn-board-flipped", Boolean(flipped));

    const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

    for (const r of rows) {
      for (const c of cols) {
        const sq = r * 8 + c;
        const piece = state.board[sq];
        const square = document.createElement("div");
        square.className = "pgn-square " + ((r + c) % 2 === 0 ? "pgn-light" : "pgn-dark");
        if (lastMove && (sq === lastMove.from || sq === lastMove.to)) {
          square.classList.add("pgn-last");
        }

        if (c === cols[0]) {
          const rank = document.createElement("span");
          rank.className = "pgn-coord pgn-coord-rank";
          rank.textContent = String(8 - r);
          square.appendChild(rank);
        }
        if (r === rows[7]) {
          const file = document.createElement("span");
          file.className = "pgn-coord pgn-coord-file";
          file.textContent = FILES[c];
          square.appendChild(file);
        }

        if (piece) {
          const pieceEl = document.createElement("span");
          pieceEl.className = "pgn-piece " + (colorOf(piece) === "w" ? "pgn-piece-white" : "pgn-piece-black");
          pieceEl.textContent = PIECE_GLYPHS[piece];
          pieceEl.setAttribute("aria-hidden", "true");
          square.appendChild(pieceEl);
        }

        square.setAttribute("data-square", sqToAlg(sq));
        boardEl.appendChild(square);
      }
    }
  }

  function renderMoveList(container, game, onSelect) {
    if (!container) return 0;
    container.innerHTML = "";
    if (!game || !game.moves.length) return 0;

    let rowStart = null;
    let rowMoves = null;

    const makeMoveButton = (move, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pgn-move";
      btn.dataset.ply = String(idx + 1);
      btn.textContent = move.san;
      btn.title = "Ir para o lance " + (idx + 1);
      btn.addEventListener("click", () => onSelect(idx + 1));
      return btn;
    };

    const startRow = (label) => {
      rowStart = document.createElement("div");
      rowStart.className = "pgn-move-row";
      const num = document.createElement("span");
      num.className = "pgn-move-num";
      num.textContent = label;
      rowMoves = document.createElement("div");
      rowMoves.className = "pgn-move-pair";
      rowStart.appendChild(num);
      rowStart.appendChild(rowMoves);
      container.appendChild(rowStart);
    };

    for (let i = 0; i < game.moves.length; i++) {
      const move = game.moves[i];
      if (move.color === "w") {
        startRow(move.number + ".");
        rowMoves.appendChild(makeMoveButton(move, i));
      } else {
        if (!rowMoves) startRow(move.number + "...");
        rowMoves.appendChild(makeMoveButton(move, i));
      }
    }

    return game.moves.length;
  }

  function highlightActiveMove(container, ply) {
    if (!container) return;
    const active = container.querySelector(".pgn-move.is-active");
    if (active) active.classList.remove("is-active");
    if (ply <= 0) return;

    const el = container.querySelector('[data-ply="' + ply + '"]');
    if (!el) return;
    el.classList.add("is-active");
    const top = el.offsetTop - container.offsetTop;
    if (top < container.scrollTop || top > container.scrollTop + container.clientHeight - 32) {
      container.scrollTop = Math.max(0, top - container.clientHeight / 2);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Interface da seção Análise                                          */
  /* ------------------------------------------------------------------ */

  function initAnalysis() {
    const boardEl = document.getElementById("pgnBoard");
    if (!boardEl) return;

    const fileInput = document.getElementById("pgnFileInput");
    const pasteToggle = document.getElementById("btnPgnPasteToggle");
    const pasteBox = document.getElementById("pgnPasteBox");
    const pasteInput = document.getElementById("pgnPasteInput");
    const analyzePastedBtn = document.getElementById("btnPgnAnalyzePasted");
    const gameSelectWrap = document.getElementById("pgnGameSelectWrap");
    const gameSelect = document.getElementById("pgnGameSelect");
    const infoEl = document.getElementById("pgnInfo");
    const helpEl = document.getElementById("pgnHelp");
    const movesWrap = document.getElementById("pgnMovesWrap");
    const movesEl = document.getElementById("pgnMoves");
    const statusEl = document.getElementById("pgnStatus");
    const chessLinkEl = document.getElementById("pgnChessLink");

    let games = [];
    let game = null;
    let ply = 0; // 0 = posição inicial; N = depois do N-ésimo lance
    let flipped = false;
    let externalNames = { white: "", black: "" }; // nomes vindos do torneio quando o PGN não tem tags

    function applyExternalLink(url) {
      const safe = safeHttpUrl(url);
      if (!chessLinkEl) return;
      chessLinkEl.hidden = !safe;
      if (safe) {
        chessLinkEl.href = safe;
        chessLinkEl.textContent = isChessComUrl(safe) ? "Ver no Chess.com ↗" : "Abrir partida online ↗";
      } else {
        chessLinkEl.removeAttribute("href");
      }
    }

    function formatDate(value) {
      const m = String(value || "").match(/^(\d{4})\.(\d{2})\.(\d{2})/);
      if (!m) return value || "";
      return m[3] + "/" + m[2] + "/" + m[1];
    }

    function resultLabel(res) {
      if (res === "1-0") return "1-0 (vitória das brancas)";
      if (res === "0-1") return "0-1 (vitória das pretas)";
      if (res === "1/2-1/2") return "1/2-1/2 (empate)";
      return "* (sem resultado)";
    }

    function renderBoard() {
      const state = game ? game.states[ply] : parseFen(START_FEN);
      const lastMove = game && ply > 0 ? game.moves[ply - 1] : null;

      renderBoardPosition(boardEl, state, lastMove, flipped);

      statusEl.textContent = "Lance " + ply + " / " + (game ? game.moves.length : 0);
      boardEl.setAttribute(
        "aria-label",
        "Tabuleiro da partida analisada" + (game && lastMove ? " após " + ply + ". " + lastMove.san : " na posição inicial")
      );
    }

    function updateMoveHighlight() {
      highlightActiveMove(movesEl, ply);
    }

    function updateControls() {
      const total = game ? game.moves.length : 0;
      const atStart = ply <= 0;
      const atEnd = !game || ply >= total;
      for (const id of ["pgnFirst", "pgnPrev"]) {
        const btn = document.getElementById(id);
        if (btn) btn.disabled = atStart;
      }
      for (const id of ["pgnNext", "pgnLast"]) {
        const btn = document.getElementById(id);
        if (btn) btn.disabled = atEnd;
      }
    }

    function renderAll() {
      renderBoard();
      updateMoveHighlight();
      updateControls();
    }

    function goTo(target) {
      if (!game) return;
      const clamped = Math.max(0, Math.min(game.moves.length, target));
      if (clamped === ply) return;
      ply = clamped;
      renderAll();
    }

    function renderMoves() {
      const count = renderMoveList(movesEl, game, goTo);
      movesWrap.hidden = count === 0;
    }

    function renderInfo() {
      if (!game) {
        infoEl.hidden = true;
        infoEl.innerHTML = "";
        gameSelectWrap.hidden = true;
        helpEl.hidden = false;
        return;
      }
      helpEl.hidden = true;
      infoEl.hidden = false;

      const meta = [];
      if (game.date) meta.push("Data: " + formatDate(game.date));
      if (game.event) meta.push(game.event);
      if (game.site) meta.push(game.site);
      if (game.round) meta.push("Rodada " + game.round);
      if (game.timeControl) meta.push("Ritmo: " + game.timeControl);
      if (game.eco || game.opening) meta.push([game.eco, game.opening].filter(Boolean).join(" · "));

      const statusBits = [];
      statusBits.push("Resultado: " + resultLabel(game.result));
      if (game.stoppedAt) {
        statusBits.push("Leitura interrompida no lance não reconhecido “" + game.stoppedAt + "”.");
      }

      const tags = game.tags || {};
      const whiteName = tags.White || externalNames.white || game.white;
      const blackName = tags.Black || externalNames.black || game.black;

      infoEl.innerHTML = "";
      const players = document.createElement("div");
      players.className = "pgn-players";
      players.innerHTML =
        '<span class="pgn-player"><i class="pgn-dot pgn-dot-white" aria-hidden="true"></i><strong>Brancas:</strong> ' +
        escapeHtml(whiteName) + "</span>" +
        '<span class="pgn-player"><i class="pgn-dot pgn-dot-black" aria-hidden="true"></i><strong>Pretas:</strong> ' +
        escapeHtml(blackName) + "</span>";
      infoEl.appendChild(players);

      if (meta.length) {
        const metaEl = document.createElement("p");
        metaEl.className = "pgn-meta";
        metaEl.textContent = meta.join(" • ");
        infoEl.appendChild(metaEl);
      }

      const status = document.createElement("p");
      status.className = "pgn-result" + (game.stoppedAt ? " is-warning" : "");
      status.textContent = statusBits.join(" ");
      infoEl.appendChild(status);
    }

    function escapeHtml(value) {
      return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function loadGameByIndex(idx) {
      if (!games[idx]) return;
      game = buildGame(games[idx], idx);
      ply = 0;
      renderMoves();
      renderInfo();
      renderAll();
    }

    function loadPgnText(textRaw) {
      applyExternalLink("");
      const text = String(textRaw || "").trim();
      if (!text) {
        showMessage("Nenhum texto PGN encontrado para analisar.");
        return;
      }

      const parsed = parsePgn(text);
      if (!parsed.length) {
        showMessage("Não foi possível ler o PGN. Verifique se o arquivo contém uma partida válida.");
        return;
      }

      // Mantém apenas partidas com pelo menos um lance legível ou tags
      games = parsed;
      gameSelect.innerHTML = "";
      parsed.forEach((raw, idx) => {
        const opt = document.createElement("option");
        opt.value = String(idx);
        const labelParts = [];
        if (raw.tags.Event) labelParts.push(raw.tags.Event);
        labelParts.push((raw.tags.White || externalNames.white || "Brancas") + " x " + (raw.tags.Black || externalNames.black || "Pretas"));
        if (raw.tags.Date) labelParts.push(formatDate(raw.tags.Date));
        opt.textContent = (idx + 1) + ". " + labelParts.join(" — ");
        gameSelect.appendChild(opt);
      });

      gameSelectWrap.hidden = parsed.length <= 1;
      if (parsed.length > 1) {
        gameSelect.value = "0";
      }
      pasteBox.hidden = true;
      loadGameByIndex(0);
    }

    function showMessage(message) {
      if (gameSelectWrap) gameSelectWrap.hidden = true;
      infoEl.hidden = true;
      helpEl.hidden = false;
      helpEl.textContent = message;
    }

    // Carrega uma partida vinda de um torneio (PGN e/ou link externo)
    function loadExternalGame(options) {
      const opts = options || {};
      const pgnText = String(opts.pgn || "").trim();
      const url = safeHttpUrl(opts.url);
      const notice = String(opts.notice || "");
      externalNames = {
        white: String(opts.white || "").trim(),
        black: String(opts.black || "").trim()
      };

      if (pgnText) {
        loadPgnText(pgnText);
        if (!game) {
          showMessage(url
            ? "Não foi possível ler o PGN desta partida. Use o botão abaixo para abri-la online."
            : (notice || "Não foi possível ler o PGN desta partida."));
        }
        applyExternalLink(url);
        return;
      }

      games = [];
      game = null;
      ply = 0;
      flipped = false;
      renderMoves();
      renderInfo();
      renderAll();
      helpEl.hidden = false;
      helpEl.textContent = notice || (url
        ? "O PGN desta partida ainda não foi cadastrado. Use o botão abaixo para abri-la online."
        : "O PGN desta partida ainda não foi cadastrado.");
      applyExternalLink(url);
    }

    // Carregar arquivo .pgn
    fileInput.addEventListener("change", () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        externalNames = { white: "", black: "" };
        loadPgnText(String(reader.result || ""));
        fileInput.value = "";
      };
      reader.onerror = () => {
        showMessage("Não foi possível abrir o arquivo. Tente novamente.");
        fileInput.value = "";
      };
      reader.readAsText(file);
    });

    // Colar PGN
    pasteToggle.addEventListener("click", () => {
      pasteBox.hidden = !pasteBox.hidden;
      if (!pasteBox.hidden) pasteInput.focus();
    });

    analyzePastedBtn.addEventListener("click", () => {
      externalNames = { white: "", black: "" };
      loadPgnText(pasteInput.value);
    });

    // Seleção de partida no arquivo
    gameSelect.addEventListener("change", () => {
      loadGameByIndex(Number(gameSelect.value) || 0);
    });

    // Navegação
    document.getElementById("pgnFirst").addEventListener("click", () => goTo(0));
    document.getElementById("pgnPrev").addEventListener("click", () => goTo(ply - 1));
    document.getElementById("pgnNext").addEventListener("click", () => goTo(ply + 1));
    document.getElementById("pgnLast").addEventListener("click", () => goTo(game ? game.moves.length : 0));
    document.getElementById("pgnFlip").addEventListener("click", () => {
      flipped = !flipped;
      renderBoard();
    });

    // Teclado: setas esquerda/direita fora de campos de texto, quando a seção está visível
    document.addEventListener("keydown", (event) => {
      if (!game) return;
      const viewerModal = document.getElementById("gameViewerModal");
      if (viewerModal && !viewerModal.hidden) return;
      const tag = (event.target && event.target.tagName) || "";
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || event.target.isContentEditable) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const section = document.getElementById("analise");
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const visible = rect.top < window.innerHeight * 0.85 && rect.bottom > window.innerHeight * 0.15;
      if (!visible) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(ply - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(ply + 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        goTo(0);
      } else if (event.key === "End") {
        event.preventDefault();
        goTo(game.moves.length);
      }
    });

    renderBoard();
    updateControls();

    loadAnalysisGameImpl = loadExternalGame;
  }

  /* ------------------------------------------------------------------ */
  /* Visualizador de partidas de torneios (modal reutilizando o tabuleiro) */
  /* ------------------------------------------------------------------ */

  let openGameViewerModal = null;
  let loadAnalysisGameImpl = null;

  function initGameViewerModal() {
    const modal = document.getElementById("gameViewerModal");
    if (!modal) return;

    const bodyEl = document.getElementById("gameViewerBody");
    const boardCol = document.getElementById("gameViewerBoardCol");
    const boardEl = document.getElementById("gameViewerBoard");
    const playersEl = document.getElementById("gameViewerPlayers");
    const noticeEl = document.getElementById("gameViewerNotice");
    const movesWrap = document.getElementById("gameViewerMovesWrap");
    const movesEl = document.getElementById("gameViewerMoves");
    const linkEl = document.getElementById("gameViewerChessLink");
    const titleEl = document.getElementById("gameViewerTitle");
    const subtitleEl = document.getElementById("gameViewerSubtitle");
    const statusEl = document.getElementById("gameViewerPlyStatus");
    const closeBtn = document.getElementById("btnCloseGameViewer");
    const btnFirst = document.getElementById("gameViewerFirst");
    const btnPrev = document.getElementById("gameViewerPrev");
    const btnNext = document.getElementById("gameViewerNext");
    const btnLast = document.getElementById("gameViewerLast");
    const btnFlip = document.getElementById("gameViewerFlip");
    const gameSelectWrap = document.getElementById("gameViewerGameSelectWrap");
    const gameSelectEl = document.getElementById("gameViewerGameSelect");

    let game = null;
    let ply = 0;
    let flipped = false;
    let currentUrl = "";
    let currentMeta = {};
    let rawGames = [];

    function loadViewerGame(idx) {
      const raw = rawGames[idx];
      if (!raw) return;
      const built = buildGame(raw, idx);
      game = built.moves.length ? built : null;
      ply = 0;
      flipped = false;
      renderMoveList(movesEl, game, goTo);
      renderDetails();
      renderAll();
    }

    function renderBoard() {
      if (!game) return;
      const state = game.states[ply];
      const lastMove = ply > 0 ? game.moves[ply - 1] : null;
      renderBoardPosition(boardEl, state, lastMove, flipped);
      statusEl.textContent = "Lance " + ply + " / " + game.moves.length;
      boardEl.setAttribute(
        "aria-label",
        "Tabuleiro da partida do torneio" + (lastMove ? " após " + ply + ". " + lastMove.san : " na posição inicial")
      );
    }

    function updateControls() {
      const total = game ? game.moves.length : 0;
      const atStart = !game || ply <= 0;
      const atEnd = !game || ply >= total;
      btnFirst.disabled = atStart;
      btnPrev.disabled = atStart;
      btnNext.disabled = atEnd;
      btnLast.disabled = atEnd;
      btnFlip.disabled = !game;
    }

    function renderAll() {
      renderBoard();
      highlightActiveMove(movesEl, ply);
      updateControls();
    }

    function goTo(target) {
      if (!game) return;
      const clamped = Math.max(0, Math.min(game.moves.length, target));
      if (clamped === ply) return;
      ply = clamped;
      renderAll();
    }

    function renderDetails() {
      const hasPgn = Boolean(game && game.moves.length > 0);
      const hasUrl = Boolean(currentUrl);
      const hadPgnText = Boolean(currentMeta.pgnText);

      boardCol.hidden = !hasPgn;
      bodyEl.classList.toggle("is-single", !hasPgn);
      movesWrap.hidden = !hasPgn;
      playersEl.hidden = !hasPgn;

      if (hasPgn) {
        const tags = game.tags || {};
        const whiteName = tags.White || currentMeta.white || "Brancas";
        const blackName = tags.Black || currentMeta.black || "Pretas";
        playersEl.innerHTML =
          '<span class="pgn-player"><i class="pgn-dot pgn-dot-white" aria-hidden="true"></i><strong>Brancas:</strong> ' +
          escapeText(whiteName) + "</span>" +
          '<span class="pgn-player"><i class="pgn-dot pgn-dot-black" aria-hidden="true"></i><strong>Pretas:</strong> ' +
          escapeText(blackName) + "</span>";
      } else {
        playersEl.innerHTML = "";
      }

      let notice = "";
      if (!hasPgn && hadPgnText) {
        notice = hasUrl
          ? "Não foi possível ler o PGN desta partida. Use o botão abaixo para abri-la no Chess.com."
          : "Não foi possível ler o PGN desta partida.";
      } else if (!hasPgn) {
        notice = hasUrl
          ? "O PGN desta partida ainda não foi cadastrado. Use o botão abaixo para abri-la no Chess.com."
          : "O PGN desta partida ainda não foi cadastrado.";
      } else if (game.stoppedAt) {
        notice = "A leitura do PGN foi interrompida no lance não reconhecido “" + game.stoppedAt + "”.";
      }
      noticeEl.hidden = !notice;
      noticeEl.textContent = notice;
      noticeEl.classList.toggle("is-warning", Boolean(hasPgn && game.stoppedAt));

      linkEl.hidden = !hasUrl;
      if (hasUrl) {
        linkEl.href = currentUrl;
        linkEl.textContent = isChessComUrl(currentUrl) ? "Ver no Chess.com ↗" : "Abrir partida online ↗";
      }
    }

    function close() {
      modal.hidden = true;
      game = null;
      rawGames = [];
      currentUrl = "";
      currentMeta = {};
      if (movesEl) movesEl.innerHTML = "";
      if (gameSelectWrap) gameSelectWrap.hidden = true;
      if (gameSelectEl) gameSelectEl.innerHTML = "";
    }

    function open(options) {
      const opts = options || {};
      currentMeta = { ...opts };
      currentUrl = safeHttpUrl(opts.url);
      currentMeta.pgnText = String(opts.pgn || "").trim();

      titleEl.textContent = opts.title || "Partida do torneio";
      const subtitle = opts.subtitle || "Revise a partida lance a lance.";
      subtitleEl.textContent = subtitle;
      subtitleEl.hidden = !subtitle;

      game = null;
      rawGames = [];
      if (currentMeta.pgnText) {
        try {
          rawGames = parsePgn(currentMeta.pgnText);
        } catch {
          rawGames = [];
        }
      }

      if (gameSelectEl && gameSelectWrap) {
        gameSelectEl.innerHTML = "";
        rawGames.forEach((raw, idx) => {
          const opt = document.createElement("option");
          opt.value = String(idx);
          const tags = raw.tags || {};
          const labelParts = [];
          if (tags.Event) labelParts.push(tags.Event);
          labelParts.push((tags.White || opts.white || "Brancas") + " x " + (tags.Black || opts.black || "Pretas"));
          opt.textContent = (rawGames.length > 1 ? (idx + 1) + ". " : "") + labelParts.join(" — ");
          gameSelectEl.appendChild(opt);
        });
        gameSelectWrap.hidden = rawGames.length <= 1;
        if (rawGames.length > 1) gameSelectEl.value = "0";
      }

      if (rawGames.length) {
        const built = buildGame(rawGames[0], 0);
        if (built.moves.length) game = built;
      }

      ply = 0;
      flipped = false;
      renderMoveList(movesEl, game, goTo);
      renderDetails();
      renderAll();
      modal.hidden = false;
      closeBtn.focus();
    }

    if (gameSelectEl) {
      gameSelectEl.addEventListener("change", () => {
        loadViewerGame(Number(gameSelectEl.value) || 0);
      });
    }

    closeBtn.addEventListener("click", close);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) close();
    });

    btnFirst.addEventListener("click", () => goTo(0));
    btnPrev.addEventListener("click", () => goTo(ply - 1));
    btnNext.addEventListener("click", () => goTo(ply + 1));
    btnLast.addEventListener("click", () => goTo(game ? game.moves.length : 0));
    btnFlip.addEventListener("click", () => {
      if (!game) return;
      flipped = !flipped;
      renderBoard();
    });

    document.addEventListener("keydown", (event) => {
      if (modal.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (!game) return;
      const tag = (event.target && event.target.tagName) || "";
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (event.target && event.target.isContentEditable)) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(ply - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(ply + 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        goTo(0);
      } else if (event.key === "End") {
        event.preventDefault();
        goTo(game.moves.length);
      }
    });

    openGameViewerModal = open;
  }

  // API pública (também usada para testes do motor/parser)
  const api = {
    START_FEN,
    parseFen,
    applyMove,
    getLegalMoves,
    findMove,
    computeSan,
    normalizeSanToken,
    parsePgn,
    tokenizeMovetext,
    buildGame,
    sqToAlg,
    algToSq,
    openGameViewer: function (options) {
      if (typeof openGameViewerModal === "function") {
        openGameViewerModal(options);
        return true;
      }
      return false;
    },
    loadAnalysisGame: function (options) {
      if (typeof loadAnalysisGameImpl === "function") {
        loadAnalysisGameImpl(options);
        return true;
      }
      return false;
    }
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.ApoxPgn = api;

  if (typeof document !== "undefined") {
    const initViewers = () => {
      initAnalysis();
      initGameViewerModal();
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initViewers);
    } else {
      initViewers();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
