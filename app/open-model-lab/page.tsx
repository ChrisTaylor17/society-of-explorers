import type { Metadata } from 'next';
import Link from 'next/link';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import { body, button, card, gold, h1, h2, label, lead, main, muted, page, parchment, primary, small } from '@/lib/circles/ui';
import { CATEGORY_ROWS, FAILURE_TYPES, SUITE } from '@/lib/model-lab/practiceData';
import { CATEGORY_LABELS, FAILURE_LABELS, LIMITS, PUBLIC_STEPS, SAMPLE_TASK_IDEAS, TASK_PROPOSAL_MAILTO } from '@/lib/model-lab/content';

export const metadata: Metadata = {
  title: 'Open Model Lab: which AI can be trusted with the work?',
  description:
    'How Society of Explorers tests AI models fairly: same instructions, blind scoring, named failures, and a rule that a new model is only used if it is not worse. Currently practice data only.',
};

const banner = {
  background: '#1a1405',
  border: `1px solid ${gold}`,
  padding: '14px 18px',
  margin: '0 0 2rem',
  color: parchment,
  fontSize: '17px',
  lineHeight: 1.5,
} as const;

const cell = { padding: '10px 12px', borderBottom: `1px solid ${gold}22`, textAlign: 'left', verticalAlign: 'top', fontSize: '16px', color: parchment } as const;
const head = { ...cell, fontFamily: 'Cinzel, serif', fontSize: '12px', letterSpacing: '0.1em', color: gold, textTransform: 'uppercase', fontWeight: 400 } as const;

export default function OpenModelLabPage() {
  return (
    <div style={page}>
      <PublicNav />
      <main id="main" style={main}>
        <p style={label}>Open Model Lab</p>
        <h1 style={h1}>Which AI can be trusted with the work?</h1>
        <p style={lead}>
          Every AI company says its model is best. We would rather measure it. The Open Model Lab is a small, fair test bench where the same
          tasks go to different models under the same rules, the answers are scored blind, and every mistake is given a name. Members can
          help decide what gets tested.
        </p>

        <div style={banner} role="note">
          <strong style={{ color: gold }}>Practice data only.</strong>{' '}No real AI model has been tested yet. The numbers below came from
          scripted stand-ins we built to prove the machinery works. They say nothing about any real company&rsquo;s model. Real results will
          be added only after we say so here, with the date and version.
        </div>

        <h2 style={h2}>Why a salon cares</h2>
        <p style={body}>
          Society of Explorers uses AI to host conversations with great thinkers, and the first rule of any inquiry is that the voice at the
          table does not invent its sources. A model can sound wise and still make things up. So before one is allowed to speak for Socrates,
          or to help run a Circle, it has to show its work on tasks where we know the answer, including tasks built to tempt it into bluffing.
          The same tests help the studio behind this site, CONSILIENCE, pick which model each of its small-business assistants should use.
        </p>

        <h2 style={h2}>How a test works</h2>
        <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
          {PUBLIC_STEPS.map(([t, d], i) => (
            <li key={t} style={card}>
              <p style={{ ...body, margin: 0 }}>
                <strong style={{ color: parchment }}>{i + 1}. {t}.</strong> {d}
              </p>
            </li>
          ))}
        </ol>

        <h2 style={h2}>What a result looks like</h2>
        <p style={body}>
          Seven kinds of work, {SUITE.mainTasks} tasks, each run {SUITE.repeats} times. Below is the shape of a weekly report, filled with practice data from
          two scripted stand-ins, <em>Model A</em> and <em>Model B</em>. It is a picture of the format, not a finding.
        </p>
        <div style={{ ...card, overflowX: 'auto' }}>
          <p style={{ ...small, marginBottom: '0.75rem', color: gold }}>PRACTICE DATA · scripted stand-ins · not real models</p>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '520px' }}>
            <caption style={{ ...small, textAlign: 'left', paddingBottom: '8px' }}>Share of runs that fully succeeded, by kind of work</caption>
            <thead>
              <tr>
                <th scope="col" style={head}>Kind of work</th>
                <th scope="col" style={head}>Tasks</th>
                <th scope="col" style={head}>Model A</th>
                <th scope="col" style={head}>Model B</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORY_ROWS.map((r) => {
                const L = CATEGORY_LABELS[r.id] ?? { name: r.id, blurb: '' };
                return (
                  <tr key={r.id}>
                    <th scope="row" style={{ ...cell, fontWeight: 400 }}>
                      {L.name}
                      <span style={{ display: 'block', ...small, fontSize: '14px' }}>{L.blurb}</span>
                    </th>
                    <td style={cell}>{r.tasks}</td>
                    <td style={cell}>{r.a}%</td>
                    <td style={cell}>{r.b}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ ...card, marginTop: '12px', overflowX: 'auto' }}>
          <p style={{ ...small, marginBottom: '0.75rem', color: gold }}>PRACTICE DATA · scripted stand-ins · not real models</p>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '420px' }}>
            <caption style={{ ...small, textAlign: 'left', paddingBottom: '8px' }}>Mistakes, counted by kind, over four practice weeks</caption>
            <thead>
              <tr>
                <th scope="col" style={head}>Kind of mistake</th>
                <th scope="col" style={head}>Model A</th>
                <th scope="col" style={head}>Model B</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(FAILURE_TYPES).map(([k, [a, b]]) => (
                <tr key={k}>
                  <th scope="row" style={{ ...cell, fontWeight: 400 }}>{FAILURE_LABELS[k] ?? k}</th>
                  <td style={cell}>{a}</td>
                  <td style={cell}>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p style={{ ...small, marginTop: '0.75rem' }}>
          Real reports will also show what each correct answer cost, how often a run had to be retried, and which categories are on the
          current model, on trial, or switched back.
        </p>

        <h2 style={h2}>Propose a test</h2>
        <p style={body}>
          The best tests come from people who read closely. If you know a question where an AI is likely to bluff, a trap in a famous text,
          or a claim that is easy to get wrong, send it in. We rewrite every idea ourselves, check it against a public source, and keep the
          final task private so no model can study it. You are credited by first name or handle if you like.
        </p>
        <ul style={{ ...body, paddingLeft: '1.2rem' }}>
          {SAMPLE_TASK_IDEAS.map((s) => <li key={s} style={{ marginBottom: '0.5rem' }}>{s}</li>)}
        </ul>
        <p style={{ margin: '1rem 0' }}>
          <a href={TASK_PROPOSAL_MAILTO} style={primary}>EMAIL A TASK IDEA</a>
        </p>
        <p style={small}>
          This opens your email app. Nothing is stored on this site. Please do not send private information about yourself or anyone else.
        </p>

        <h2 style={h2}>What we will not do</h2>
        <ul style={{ ...body, paddingLeft: '1.2rem' }}>
          <li style={{ marginBottom: '0.5rem' }}>Publish the real test tasks, answer keys or judging notes.</li>
          <li style={{ marginBottom: '0.5rem' }}>Claim a real model is better or worse before a real, dated, versioned run exists.</li>
          <li style={{ marginBottom: '0.5rem' }}>Take money from a model company in exchange for a result.</li>
          <li style={{ marginBottom: '0.5rem' }}>Use member messages or Circle conversations as test material.</li>
        </ul>

        <h2 style={h2}>Limits, stated up front</h2>
        <ul style={{ ...body, paddingLeft: '1.2rem' }}>
          {LIMITS.map((s) => <li key={s} style={{ marginBottom: '0.5rem' }}>{s}</li>)}
        </ul>

        <h2 style={h2}>Keep exploring</h2>
        <p style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', margin: 0 }}>
          <Link href="/council" style={button}>COUNCIL</Link>
          <Link href="/circles" style={button}>CIRCLES</Link>
          <Link href="/roadmap" style={button}>ROADMAP</Link>
        </p>
        <p style={{ ...small, marginTop: '1.5rem', color: muted }}>
          Open Model Lab is a Society of Explorers inquiry. CONSILIENCE Systems uses the same method to choose models for its own assistants.
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}
