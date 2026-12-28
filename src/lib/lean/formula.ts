/**
 * The small logical language in which Claude writes premises and conclusions. It is Lean's own notation for
 * predicate logic, plus □ (necessarily), ◇ (possible in principle), Can (possible in practice), Ought and May. Formulas come from a language model that
 * read text from anywhere, so whatever does not parse as plain logic is refused before Lean sees it.
 */
export type Expression =
  | { kind: 'quantifier'; symbol: string; binders: { name: string; type: string | null }[]; body: Expression }
  | { kind: 'prefix'; symbol: string; body: Expression }
  | { kind: 'infix'; symbol: string; left: Expression; right: Expression }
  | { kind: 'apply'; head: string; args: Expression[] };

export class UnsafeLeanError extends Error {}

const TOKEN = /\s*(?:([\p{L}_][\p{L}\p{N}_']*)|([∀∃¬∧∨→↔=≠(),:□◇]))/uy;
const INFIX: Record<string, number> = { '↔': 20, '→': 25, '∨': 30, '∧': 35, '=': 50, '≠': 50 };
const RIGHT_ASSOCIATIVE = new Set(['→', '∨', '∧']);
const PREFIX = new Set(['¬', '□', '◇', 'Can', 'Ought', 'May']);
const PREFIX_STRENGTH = 40;

/** Names with a meaning of their own, in this language or in the Lean code around a formula. */
const RESERVED = /^(?:Entity|Prop|Type|World|Access|Feasible|Ideal|here|w\d+|Can|Ought|May|True|False|sorry|Step|verdict)$/;

export function assertName(name: string): void {
  if (!/^[\p{L}][\p{L}\p{N}_']*$/u.test(name) || RESERVED.test(name)) throw new UnsafeLeanError(`Name not allowed: ${name}`);
}

export function assertType(text: string): void {
  const parser = new Parser(text);
  parser.type();
  parser.end();
}

/** Parses a formula in which only the given names, and variables bound in the formula itself, may occur. */
export function parseFormula(text: string, names: Iterable<string>): Expression {
  const parser = new Parser(text);
  const expression = parser.expression(0, new Set(names));
  parser.end();
  return expression;
}

class Parser {
  readonly #text: string;
  readonly #tokens: string[] = [];
  #position = 0;

  constructor(text: string) {
    this.#text = text;
    const source = text.trimEnd();
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < source.length) {
      const start = TOKEN.lastIndex;
      const match = TOKEN.exec(source);
      if (!match) throw new UnsafeLeanError(`Symbol not allowed at "${source.slice(start).trim().slice(0, 20)}" in: ${text}`);
      this.#tokens.push(match[1] ?? match[2]!);
    }
  }

  expression(strength: number, names: Set<string>): Expression {
    let left = this.#operand(names);
    for (let symbol = this.#peek(); symbol in INFIX && INFIX[symbol]! >= strength; symbol = this.#peek()) {
      this.#position++;
      const right = this.expression(INFIX[symbol]! + (RIGHT_ASSOCIATIVE.has(symbol) ? 0 : 1), names);
      left = { kind: 'infix', symbol, left, right };
    }
    return left;
  }

  #operand(names: Set<string>): Expression {
    const symbol = this.#peek();
    if (symbol === '∀' || symbol === '∃') {
      this.#position++;
      const binders = this.#binders();
      this.#expect(',');
      return { kind: 'quantifier', symbol, binders, body: this.expression(0, new Set([...names, ...binders.map(({ name }) => name)])) };
    }
    if (PREFIX.has(symbol)) {
      this.#position++;
      return { kind: 'prefix', symbol, body: this.expression(PREFIX_STRENGTH, names) };
    }
    const first = this.#atom(names);
    const args: Expression[] = [];
    while (this.#peek() === '(' || isWord(this.#peek())) args.push(this.#atom(names));
    if (args.length === 0) return first;
    if (first.kind !== 'apply') this.#fail('Only a name can be applied to something');
    return { ...first, args: [...first.args, ...args] };
  }

  #atom(names: Set<string>): Expression {
    const token = this.#peek();
    if (token === '(') {
      this.#position++;
      const inner = this.expression(0, names);
      this.#expect(')');
      return inner;
    }
    if (!isWord(token)) this.#fail(token ? `Unexpected "${token}"` : 'Unexpected end');
    if (!names.has(token)) this.#fail(`Unknown name "${token}"`);
    this.#position++;
    return { kind: 'apply', head: token, args: [] };
  }

  #binders(): { name: string; type: string | null }[] {
    const binders: { name: string; type: string | null }[] = [];
    while (this.#peek() === '(') {
      this.#position++;
      const variables = this.#variables();
      this.#expect(':');
      const type = this.type();
      this.#expect(')');
      binders.push(...variables.map((name) => ({ name, type })));
    }
    if (binders.length > 0) return binders;
    const variables = this.#variables();
    let type: string | null = null;
    if (this.#peek() === ':') {
      this.#position++;
      type = this.type();
    }
    return variables.map((name) => ({ name, type }));
  }

  #variables(): string[] {
    const variables: string[] = [];
    for (let token = this.#peek(); isWord(token); token = this.#peek()) {
      assertName(token);
      variables.push(token);
      this.#position++;
    }
    if (variables.length === 0) this.#fail('Expected a variable');
    return variables;
  }

  type(): string {
    let left = this.#peek();
    if (left === '(') {
      this.#position++;
      left = `(${this.type()})`;
      this.#expect(')');
    } else if (left === 'Entity' || left === 'Prop') {
      this.#position++;
    } else {
      this.#fail(`Expected a type, found "${left}"`);
    }
    if (this.#peek() !== '→') return left;
    this.#position++;
    return `${left} → ${this.type()}`;
  }

  end(): void {
    if (this.#position < this.#tokens.length) this.#fail(`Unexpected "${this.#peek()}"`);
  }

  #peek(): string {
    return this.#tokens[this.#position] ?? '';
  }

  #expect(token: string): void {
    if (this.#peek() !== token) this.#fail(`Expected "${token}"`);
    this.#position++;
  }

  #fail(problem: string): never {
    throw new UnsafeLeanError(`${problem} in: ${this.#text}`);
  }
}

function isWord(token: string): boolean {
  return /^[\p{L}_]/u.test(token) && !PREFIX.has(token);
}

export function usesSymbol(expression: Expression, symbols: string[]): boolean {
  switch (expression.kind) {
    case 'quantifier':
      return usesSymbol(expression.body, symbols);
    case 'prefix':
      return symbols.includes(expression.symbol) || usesSymbol(expression.body, symbols);
    case 'infix':
      return usesSymbol(expression.left, symbols) || usesSymbol(expression.right, symbols);
    case 'apply':
      return expression.args.some((arg) => usesSymbol(arg, symbols));
  }
}

/** What is a plain fact in predicate logic is something that can differ per world here. */
export function typeInWorlds(type: string): string {
  return type.replaceAll('Prop', 'World → Prop');
}

/** The worlds each symbol is about, and whether it is about all of them or at least one. */
const WORLDS: Record<string, { relation: string; all: boolean }> = {
  '□': { relation: 'Access', all: true },
  '◇': { relation: 'Access', all: false },
  Can: { relation: 'Feasible', all: false },
  Ought: { relation: 'Ideal', all: true },
  May: { relation: 'Ideal', all: false },
};

/** Writes out a formula as what it says about one world. */
export function renderInWorld(expression: Expression, world: string, depth = 1): string {
  switch (expression.kind) {
    case 'quantifier': {
      const binders = expression.binders.map(({ name, type }) => `(${name} : ${typeInWorlds(type ?? 'Entity')})`).join(' ');
      return `(${expression.symbol} ${binders}, ${renderInWorld(expression.body, world, depth)})`;
    }
    case 'prefix': {
      if (expression.symbol === '¬') return `(¬ ${renderInWorld(expression.body, world, depth)})`;
      const other = `w${depth}`;
      const body = renderInWorld(expression.body, other, depth + 1);
      const { relation, all } = WORLDS[expression.symbol]!;
      return all
        ? `(∀ ${other}, ${relation} ${world} ${other} → ${body})`
        : `(∃ ${other}, ${relation} ${world} ${other} ∧ ${body})`;
    }
    case 'infix': {
      const side = (part: Expression) =>
        expression.symbol === '=' || expression.symbol === '≠' ? renderTerm(part) : renderInWorld(part, world, depth);
      return `(${side(expression.left)} ${expression.symbol} ${side(expression.right)})`;
    }
    case 'apply':
      return `${[expression.head, ...expression.args.map(renderTerm)].join(' ')} ${world}`;
  }
}

function renderTerm(expression: Expression): string {
  if (expression.kind !== 'apply') throw new UnsafeLeanError('With □, ◇, Can, Ought or May, a name can only be applied to names, not to whole formulas');
  if (expression.args.length === 0) return expression.head;
  return `(${[expression.head, ...expression.args.map(renderTerm)].join(' ')})`;
}
