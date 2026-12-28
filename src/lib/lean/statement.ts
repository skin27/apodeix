import { assertName, assertType, parseFormula, renderInWorld, typeInWorlds, UnsafeLeanError, usesSymbol, type Expression } from './formula.ts';

/** One step of an argument in logic. Once built, it is never changed by whoever tries to prove it. */
export interface Statement {
  vocabulary: { name: string; type: string; meaning: string }[];
  premises: string[];
  conclusion: string;
}

/** What a proof is supposed to establish about a statement. */
export type Claim = 'valid' | 'invalid' | 'contradictory';

interface ParsedStatement {
  premises: Expression[];
  conclusion: Expression;
  necessity: boolean;
  practice: boolean;
  obligation: boolean;
}

function parse({ vocabulary, premises, conclusion }: Statement): ParsedStatement {
  const names = new Set<string>();
  for (const { name, type } of vocabulary) {
    assertName(name);
    assertType(type);
    if (names.has(name)) throw new UnsafeLeanError(`Name defined twice: ${name}`);
    names.add(name);
  }
  const parsed = [...premises, conclusion].map((formula) => parseFormula(formula, names));
  return {
    premises: parsed.slice(0, -1),
    conclusion: parsed.at(-1)!,
    necessity: parsed.some((formula) => usesSymbol(formula, ['□', '◇', 'Can'])),
    practice: parsed.some((formula) => usesSymbol(formula, ['Can'])),
    obligation: parsed.some((formula) => usesSymbol(formula, ['Ought', 'May'])),
  };
}

/** Whether the conclusion says that something is possible or permitted, and not that it is so. */
export function concludesPossibility(statement: Statement): boolean {
  return usesSymbol(parse(statement).conclusion, ['◇', 'Can', 'May']);
}

export function logicOf(statement: Statement): string {
  const { necessity, obligation } = parse(statement);
  return ['predicate logic', necessity && 'necessity and possibility (S5)', obligation && 'obligation and permission (standard deontic logic)']
    .filter(Boolean)
    .join(', with ');
}

const FORBIDDEN_WORDS = [
  'sorry admit axiom theorem lemma def abbrev example instance class structure inductive coinductive mutual',
  'macro macro_rules syntax declare_syntax_cat elab elab_rules by_elab notation infix infixl infixr prefix postfix',
  'run_tac run_cmd run_elab run_meta eval import open export initialize builtin_initialize unsafe extern implemented_by opaque',
  'attribute set_option namespace section end universe variable local scoped private protected public meta noncomputable partial',
  'include_str native native_decide IO Lean System',
].join(' ').split(' ');
const FORBIDDEN_IN_PROOF = new RegExp(
  String.raw`#|@\[|"|(?<![\p{L}\p{N}_.])(?:${FORBIDDEN_WORDS.join('|')})(?![\p{L}\p{N}_])`,
  'u',
);

export function assertSafeProof(proof: string): void {
  const found = proof.match(FORBIDDEN_IN_PROOF);
  if (found) throw new UnsafeLeanError(`Not allowed in a proof: ${found[0]}`);
}

/** Every world is possible from itself, and possibility works in both directions and in chains. This is the logic S5. */
const POSSIBLE_WORLDS = `
    (Access : World → World → Prop) (_ : ∀ w, Access w w) (_ : ∀ w v, Access w v → Access v w)
    (_ : ∀ w v u, Access w v → Access v u → Access w u)`;
/** What is actual is possible in practice, and what is possible in practice is possible in principle. Not the other way round. */
const FEASIBLE_WORLDS = `
    (Feasible : World → World → Prop) (_ : ∀ w, Feasible w w) (_ : ∀ w v, Feasible w v → Access w v)`;
/** From every world some world is ideal, so obligations never conflict. Nothing says that an ideal world is possible. */
const IDEAL_WORLDS = `
    (Ideal : World → World → Prop) (_ : ∀ w, ∃ v, Ideal w v)`;

/** The definition the proof has to be about, without any proof. */
export function renderDefinition(statement: Statement, claim: Claim): string {
  const { premises, conclusion, necessity, practice, obligation } = parse(statement);
  const worlds = necessity || obligation;
  const formulas = worlds
    ? [...premises, conclusion].map((formula) => renderInWorld(formula, 'here'))
    : [...statement.premises, statement.conclusion].map((formula) => `(${formula.trim()})`);
  if (claim === 'contradictory') formulas[formulas.length - 1] = 'False';

  const setting = worlds ? ` (World : Type) (here : World)${necessity ? POSSIBLE_WORLDS : ''}${practice ? FEASIBLE_WORLDS : ''}${obligation ? IDEAL_WORLDS : ''}\n   ` : '';
  const vocabulary = statement.vocabulary.map(({ name, type }) => ` (${name} : ${worlds ? typeInWorlds(type) : type})`).join('');
  return `def Step : Prop :=\n  ∀ (Entity : Type) [Nonempty Entity]${setting}${vocabulary},\n    ${formulas.join(' →\n    ')}\n`;
}

export function renderProof(statement: Statement, claim: Claim, proof: string): string {
  assertSafeProof(proof);
  const body = proof.split(/\r?\n/).map((line) => `  ${line}`).join('\n');
  const goal = claim === 'invalid' ? '¬ Step' : 'Step';
  return `${renderDefinition(statement, claim)}\ntheorem verdict : ${goal} := by\n${body}\n\n#print axioms verdict\n`;
}
