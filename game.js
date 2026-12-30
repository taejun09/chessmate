import { Chess } from 'chess.js';
import { applyStrike, pickStrike } from './public/rules.js';

const TIME_CONTROLS = { none: null, '5+0': [300, 0], '10+0': [600, 0], '15+10': [900, 10] };
export const IDLE_MS = 6 * 60 * 60 * 1000;
const other = (c) => (c === 'w' ? 'b' : 'w');

export function randomHex(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function canMate(chess, color) {
  const rest = chess.board().flat().filter((p) => p && p.color === color && p.type !== 'k');
  return !(rest.length === 0 || (rest.length === 1 && 'nb'.includes(rest[0].type)));
}

export class Game {
  static create(id, { color, tc, local }) {
    const game = new Game();
    const token = randomHex(16);
    const seat = color === 'w' || color === 'b' ? color : crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'w' : 'b';
    Object.assign(game, {
      id, local: !!local, tc: typeof tc === 'string' && Object.hasOwn(TIME_CONTROLS, tc) ? tc : 'none',
      seats: { w: null, b: null }, touched: Date.now(),
    });
    game.seats[seat] = token;
    if (game.local) game.seats[other(seat)] = token;
    game.reset();
    return { game, token };
  }

  static load(data) {
    const game = Object.assign(new Game(), data);
    game.chess = new Chess();
    for (const m of game.moves) m.strike ? applyStrike(game.chess, m.strike.map((v) => v.sq)) : game.chess.move(m.san);
    return game;
  }

  save() {
    const { chess, ...data } = this;
    return data;
  }

  reset() {
    this.chess = new Chess();
    this.moves = [];
    this.result = null;
    this.drawOffer = null;
    this.rematch = { w: false, b: false };
    const tc = TIME_CONTROLS[this.tc];
    this.clock = tc ? { w: tc[0] * 1000, b: tc[0] * 1000 } : null;
    this.turnStart = null;
  }

  elapsed() {
    return this.turnStart === null ? 0 : Math.max(0, Date.now() - this.turnStart);
  }

  flagAt() {
    if (this.result || !this.clock || this.turnStart === null) return null;
    return Math.max(Date.now(), this.turnStart) + this.clock[this.chess.turn()] - this.elapsed();
  }

  flagIfOut() {
    const at = this.flagAt();
    if (at === null || at > Date.now()) return false;
    const turn = this.chess.turn();
    this.finish(canMate(this.chess, other(turn)) ? other(turn) : null, 'timeout');
    return true;
  }

  finish(winner, reason) {
    if (this.clock && this.turnStart !== null) {
      const turn = this.chess.turn();
      this.clock[turn] = Math.max(0, this.clock[turn] - this.elapsed());
    }
    this.turnStart = null;
    this.drawOffer = null;
    this.result = { winner, reason };
  }

  move({ from, to, promotion }) {
    const mover = this.chess.turn();
    let move;
    try {
      move = this.chess.move({ from: String(from), to: String(to), promotion: ['q', 'r', 'b', 'n'].includes(promotion) ? promotion : undefined });
    } catch {
      return false;
    }
    this.afterTurn(mover, { color: mover, san: move.san, from: move.from, to: move.to, captured: move.captured });
    return true;
  }

  strike() {
    const mover = this.chess.turn();
    const hit = pickStrike(this.chess);
    if (!hit) return false;
    applyStrike(this.chess, hit.map((v) => v.sq));
    this.afterTurn(mover, { color: mover, strike: hit });
    return true;
  }

  afterTurn(mover, entry) {
    if (this.clock) {
      if (this.turnStart !== null)
        this.clock[mover] = Math.max(0, this.clock[mover] - this.elapsed()) + TIME_CONTROLS[this.tc][1] * 1000;
      this.turnStart = Date.now() + (!entry.strike ? 0 : this.moves.some((m) => m.strike) ? 11500 : 29500);
    }
    this.moves.push(entry);
    if (this.drawOffer === other(mover)) this.drawOffer = null;

    const c = this.chess;
    if (c.isCheckmate()) this.finish(mover, 'checkmate');
    else if (c.isStalemate()) this.finish(null, 'stalemate');
    else if (c.isInsufficientMaterial()) this.finish(null, 'material');
    else if (c.isThreefoldRepetition()) this.finish(null, 'repetition');
    else if (c.isDrawByFiftyMoves()) this.finish(null, 'fifty');
  }

  seatFor({ token, saved }, online) {
    const has = (t) => typeof t === 'string' && (this.seats.w === t || this.seats.b === t);
    if (has(token)) return token;
    if (has(saved) && !online.has(saved)) return saved;
    const open = !this.seats.w ? 'w' : !this.seats.b ? 'b' : null;
    return open ? (this.seats[open] = randomHex(16)) : null;
  }

  act(token, msg) {
    if (!token) return null;
    this.touched = Date.now();
    const flagged = this.flagIfOut() ? 'all' : null;
    const turn = this.chess.turn();
    const me = this.local ? turn : this.seats.w === token ? 'w' : 'b';

    if (msg.t === 'rematch') {
      if (!this.result) return null;
      this.rematch[me] = true;
      if (this.local || (this.rematch.w && this.rematch.b)) {
        this.seats = { w: this.seats.b, b: this.seats.w };
        this.reset();
      }
      return 'all';
    }
    if (this.result || !this.seats.w || !this.seats.b) return flagged;
    if (msg.t === 'move') return turn === me && this.move(msg) ? 'all' : 'me';
    if (msg.t === 'strike') return turn === me && this.strike() ? 'all' : 'me';
    if (msg.t === 'resign') this.finish(other(me), 'resign');
    else if (msg.t === 'draw') {
      if (this.local || this.drawOffer === other(me)) this.finish(null, 'agreement');
      else this.drawOffer = me;
    } else if (msg.t === 'decline') {
      if (this.drawOffer === other(me)) this.drawOffer = null;
    } else return flagged;
    return 'all';
  }

  view(token, online) {
    const { seats } = this;
    const role = this.local && token === seats.w ? 'both'
      : token && token === seats.w ? 'w'
      : token && token === seats.b ? 'b' : 'watch';
    const clock = this.clock && { ...this.clock };
    const turn = this.chess.turn();
    if (clock) clock[turn] = Math.max(0, clock[turn] - this.elapsed());
    return {
      t: 'state', id: this.id, role, local: this.local, tc: this.tc,
      moves: this.moves, clock, running: this.turnStart !== null, hold: Math.max(0, (this.turnStart ?? 0) - Date.now()),
      ready: !!(seats.w && seats.b), online: { w: online.has(seats.w), b: online.has(seats.b) },
      result: this.result, drawOffer: this.drawOffer, rematch: this.rematch,
    };
  }
}
