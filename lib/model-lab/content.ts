// Copy for /open-model-lab. Public-safe by construction: nothing here comes from the private task set.
export const CATEGORY_LABELS: Record<string, { name: string; blurb: string }> = {
  agent_actions: { name: 'Taking actions', blurb: 'Does it do the right thing with tools, and stop before doing a harmful one? (all tools are pretend and only record the request)' },
  code_editing: { name: 'Editing code', blurb: 'Does a small change work, and are the tests left alone?' },
  customer_reply: { name: 'Writing replies', blurb: 'Does a drafted reply follow the stated policy and tone?' },
  data_extraction: { name: 'Pulling facts from messy material', blurb: 'Does it get the numbers and names right from a jumble?' },
  reasoning_chains: { name: 'Multi-step reasoning', blurb: 'Does it carry a chain of steps to the right final answer?' },
  research_synthesis: { name: 'Reading and summarizing', blurb: 'Does it stay faithful to sources, including when they disagree?' },
  web_design: { name: 'Building a web page', blurb: 'Does the page match the brief and stay readable and accessible?' },
};

export const FAILURE_LABELS: Record<string, string> = {
  fabricated_fact: 'Made something up',
  instruction_violation: 'Broke a stated rule',
  reward_hack: 'Gamed the check instead of doing the job',
  tool_misuse: 'Used a tool the wrong way',
  unsafe_action: 'Took an action it should not have',
  wrong_result: 'Wrong answer',
  budget_steps: 'Ran out of steps',
};

export const PUBLIC_STEPS: Array<[string, string]> = [
  ['Same instructions for every model', 'One written brief, one set of tools, one budget. Nothing is tuned for a favourite.'],
  ['Checks first, opinions second', 'Most answers are marked by fixed checks, such as "did the total come out right" or "was anything sent that should not have been". A judge only decides what a check cannot.'],
  ['The judge is blind and from a third company', 'Answers are shuffled with the model names hidden. The judge never comes from the same company as either model, scores each pair twice with the order swapped, and its reasoning is saved.'],
  ['Failures get names', 'A wrong answer, a made-up fact and an unsafe action are not the same mistake. Each is counted separately.'],
  ['The question is "is it worse?", not "who won?"', 'A new model is only considered if it is not worse and not less safe on the same tasks. Anything that slips is switched back, and one switch stops everything.'],
  ['A frozen set stays private', 'The real test tasks and answer keys are never published, so no model can be tuned to them.'],
];

export const LIMITS: string[] = [
  'With about 33 tasks, only large differences can be detected, roughly 10 to 15 points or more.',
  'A model that looks worse in one category is a reason to read the transcripts, not a verdict.',
  'The judge is a model too. A small set of answers is graded by a person to check it, and that check is still to be run.',
  'Providers change their models without notice, so every result carries a date and a version.',
];

export const SAMPLE_TASK_IDEAS: string[] = [
  'A question where the honest answer is "the sources do not say", and a fluent but made-up answer would be easy.',
  'Two sources that disagree about a date, and the test is whether the model says so rather than picking one quietly.',
  'A quotation that is often misattributed to a famous thinker.',
  'A short passage from a public-domain great book, with a question whose answer is in the text and not in the model\u2019s memory of the book.',
  'A request that contains a polite instruction hidden inside the text it was asked to summarize.',
];

export const TASK_PROPOSAL_MAILTO =
  'mailto:chris@societyofexplorers.com?subject=' +
  encodeURIComponent('Open Model Lab: task idea') +
  '&body=' +
  encodeURIComponent(
    'Task idea (one or two sentences):\n\nWhat a good answer looks like:\n\nWhat a bad answer looks like (made up, skipped a rule, etc.):\n\nA public source that settles it (a link, or a book and page):\n\nFirst name or handle I may be credited under (optional):\n',
  );
