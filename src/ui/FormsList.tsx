// A word's inflected forms as a small labelled grid. Absent and null forms
// are left out. Used by the flashcard back (Study) and the situation task.

import type { Word, WordForms } from '../data-types';

const FORM_LABELS: [keyof WordForms, string][] = [
  ['indefPl', 'plural'],
  ['defSg', 'definite'],
  ['defPl', 'definite plural'],
  ['present', 'present'],
  ['past', 'past'],
  ['perfect', 'perfect'],
  ['neuter', 'neuter'],
  ['plural', 'plural'],
  ['comparative', 'comparative'],
  ['superlative', 'superlative'],
];

export function FormsList({ word }: { word: Word }) {
  const forms = FORM_LABELS.filter(([k]) => word.forms?.[k]);
  if (!forms.length) return null;
  return (
    <dl className="forms">
      {forms.map(([k, label]) => (
        <div key={k}>
          <dt>{label}</dt>
          <dd lang="nb">{word.forms![k]}</dd>
        </div>
      ))}
    </dl>
  );
}
