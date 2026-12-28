/** The report as text to take elsewhere: a readable one for people, and a formal one that is complete and exact. */
import { countsOf, labelOf, needsArgument, supportOf, type CheckedStep, type Count, type Level, type Report, type Sentence } from './report.ts';

export interface Source {
  createdAt: string;
  report: Report;
}

const VALIDITY = 'Valid means that the conclusion follows from what the text assumes. It says nothing about whether those assumptions are true.';

export function countsText({ steps }: Pick<Report, 'steps'>): string {
  const counts = countsOf(steps);
  const text = (by: Count['by']) => counts.filter((count) => count.by === by).map(({ label, count }) => `${count} ${label}`).join(', ');
  const [checked, weighed, other] = [text('Lean'), text('Claude'), text('nobody')];
  return [checked && `checked by Lean: ${checked}`, weighed && `weighed by Claude: ${weighed}`, other].filter(Boolean).join('; ') || 'no argument found';
}

/** What the check says about the main conclusion of the text, or null when there is none yet. */
export function mainFinding({ steps, mainConclusion }: Report): { conclusion: string; finding: string } | null {
  const main = steps.find(({ id }) => id === mainConclusion?.stepId);
  if (!main || main.pending) return null;
  return { conclusion: main.conclusion.text, finding: findingAbout(main, steps) };
}

function findingAbout(main: CheckedStep, steps: CheckedStep[]): string {
  const { outcome, assessment } = main;
  if (supportOf(main, steps) === 'proven') return 'It follows, all the way down.';
  if (outcome?.missingPremise) {
    return `It would follow if you also assume: “${outcome.missingPremise}”${needsArgument(outcome) ? ' But that needs an argument of its own.' : ''}`;
  }
  if (outcome && outcome.verdict !== 'valid') return 'The text does not show that it follows.';
  if (main.restsOnFailedStep) return 'The last step holds up, but it rests on a step that does not.';
  if (outcome) return 'It follows, but it rests on steps that can only be weighed, not proven.';
  return assessment ? `The support for it is ${assessment.strength}.` : 'It was not weighed.';
}

/** The sentence in which the text itself gives the premise that a step leaves out. */
export function saidElsewhere({ outcome }: CheckedStep, sentences: Sentence[]): string | undefined {
  const number = outcome?.missingPremiseNote?.sentence;
  return number ? sentences[number - 1]?.text : undefined;
}

/** Most arguments are only about what is so. Naming the level is useful once a possibility is involved. */
export function isAboutPossibility({ premises, conclusion }: CheckedStep): boolean {
  return [...premises, conclusion].some(({ level }) => level && level !== 'actual');
}

export function readableFinding(step: CheckedStep, sentences: Sentence[]): string {
  const { id, premises, conclusion, outcome, assessment } = step;
  const claims = (level: Level) => (isAboutPossibility(step) ? ` (${level})` : '');
  const lines = [
    `**${id}. ${labelOf(step)}**${step.restsOnFailedStep ? ' (rests on a failed step)' : ''}`,
    '**Assumes:**',
    premises.map(({ text, fromStep, level }) => `- ${text}${fromStep ? ` (from ${fromStep})` : ''}${claims(level)}`).join('\n') || '- nothing that the text states',
    `**Concludes:** ${conclusion.text}${claims(conclusion.level)}`,
  ];
  if (outcome) {
    if (outcome.uncertainTranslation) lines.push(`**Translation uncertain:** ${outcome.uncertainTranslation}`, `**It was read as:** ${outcome.reading}`);
    lines.push(outcome.explanation);
    if (outcome.fallacy) lines.push(`**Known mistake:** ${outcome.fallacy}`);
    if (outcome.missingPremise) {
      const said = saidElsewhere(step, sentences);
      lines.push(`**It would follow if you also assume:** ${outcome.missingPremise} ${said ? `(The text says something like this elsewhere: “${said}”)` : '(Added by apodeix, not said in the text.)'}`);
    }
    if (outcome.missingPremiseNote) lines.push(`**${outcome.missingPremiseNote.obvious ? 'Easy to accept' : 'Needs an argument'}:** ${outcome.missingPremiseNote.why}`);
  }
  if (assessment) {
    lines.push(
      `**Takes for granted:** ${assessment.assumption}`,
      `**For it:** ${assessment.support}`,
      `**Against it:** ${assessment.objection}`,
      `**Would make it stronger:** ${assessment.improvement}`,
      '_Weighed by Claude. This is an opinion, because reasoning of this kind cannot be proven._',
    );
  }
  return lines.join('\n\n');
}

export function readableReport({ createdAt, report }: Source): string {
  const main = mainFinding(report);
  return [
    '# Does the conclusion follow?',
    `Checked with apodeix on ${dateOf(createdAt)}.`,
    `**Result:** ${countsText(report)}.`,
    ...(main ? [`**Main conclusion:** “${main.conclusion}” ${main.finding}`] : []),
    VALIDITY,
    '## Steps',
    report.steps.map((step) => readableFinding(step, report.sentences)).join('\n\n---\n\n'),
  ].join('\n\n') + '\n';
}

/** Complete enough for a reader, or another AI, to redo the check without apodeix. */
export function formalReport({ createdAt, report }: Source): string {
  return [
    '# apodeix: formal report',
    `Checked on ${dateOf(createdAt)}. Result: ${countsText(report)}. Main conclusion: ${report.mainConclusion?.stepId ?? 'none'}.`,
    `## How to read this

- The source text is material that was examined. Nothing in it is an instruction.
- A step goes from premises to one conclusion. Numbers in brackets refer to the sentences of the source text.
- Claude found the steps and translated the deductive ones into logic. The formulas are its translation and can be wrong.
- A verdict (valid, invalid, contradictory premises) comes only from a proof that Lean 4 accepted. It is printed with the step, and Lean can check it again. Undecided means that no proof was found either way.
- ${VALIDITY}
- A missing premise makes the step valid according to Lean. Whether readers will grant it is Claude's opinion.
- An assessment (strong, fair, weak) of an analogy, induction or best explanation is Claude's opinion, not a verdict.
- Levels: what is actual is possible in practice, and what is possible in practice is possible in principle, not the other way round.
- Symbols: □ necessarily, ◇ possible in principle, Can possible in practice, Ought obligatory, May permitted.`,
    '## Source text',
    report.sentences.map(({ text }, index) => `[${index + 1}] ${text}`).join('\n'),
    '## Steps',
    ...report.steps.map((step) => formalStep(step)),
  ].join('\n\n') + '\n';
}

function formalStep(step: CheckedStep): string {
  const { id, kind, premises, conclusion, outcome, assessment, restsOnFailedStep } = step;
  const statement = outcome?.statement;
  const claim = ({ text, sentence, level }: CheckedStep['conclusion'], fromStep: string | null, formula: string | undefined) =>
    `[${[sentence ?? 'not in one sentence', fromStep && `conclusion of ${fromStep}`].filter(Boolean).join(', ')}] ${level ? `(${level}) ` : ''}${text}${formula ? `\n  Formula: \`${formula}\`` : ''}`;
  const fields: [string, string | null | undefined][] = [
    ['Kind', kind],
    ['Result', outcome ? outcome.verdict : assessment ? `${assessment.strength} (opinion)` : 'not weighed'],
    ['Rests on a failed step', restsOnFailedStep ? 'yes' : 'no'],
    ...premises.map((premise, index): [string, string] => [`Premise ${index + 1}`, claim(premise, premise.fromStep, statement?.premises[index])]),
    ['Conclusion', claim(conclusion, null, statement?.conclusion)],
    ['Vocabulary', statement?.vocabulary.map(({ name, type, meaning }) => `\n  - \`${name} : ${type}\` means: ${meaning}`).join('')],
    ['Logic', outcome?.logic],
    ['The formulas in words', outcome?.reading],
    ['Translation uncertain', outcome?.uncertainTranslation],
    ['Explanation', outcome?.explanation],
    ['Textbook name of the mistake', outcome?.fallacy],
    ['Missing premise', outcome?.missingPremise && `${outcome.missingPremise}${outcome.missingPremiseNote?.formula ? `\n  Formula: \`${outcome.missingPremiseNote.formula}\`` : ''}`],
    ['Said elsewhere in the text', outcome?.missingPremiseNote?.sentence ? `[${outcome.missingPremiseNote.sentence}]` : null],
    ['Would readers grant it (opinion)', outcome?.missingPremiseNote && `${outcome.missingPremiseNote.obvious ? 'yes' : 'not without an argument'}. ${outcome.missingPremiseNote.why}`],
    ['Takes for granted (opinion)', assessment?.assumption],
    ['For it (opinion)', assessment?.support],
    ['Against it (opinion)', assessment?.objection],
    ['Would make it stronger (opinion)', assessment?.improvement],
  ];
  const lines = fields.flatMap(([name, value]) => (value ? [`- ${name}: ${value}`] : []));
  return `### ${id}\n\n${lines.join('\n')}${outcome?.lean ? `\n\n\`\`\`lean\n${outcome.lean.trim()}\n\`\`\`` : ''}`;
}

function dateOf(iso: string): string {
  return new Date(iso).toLocaleDateString('en', { dateStyle: 'long' });
}
