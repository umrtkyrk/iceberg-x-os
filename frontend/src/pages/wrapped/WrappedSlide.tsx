import { useEffect, useState, type CSSProperties } from 'react';
import { getAssetUrl } from '../../utils/assets';
import { RARITY_LINE, ROLE_LINE, TICKER, cardCopy, memberSince, type SlideModel } from './copy';
import type { CubeWrappedData, WrappedCard } from './types';

export const CANVAS = { width: 1080, height: 1920 };

/** Entry order of an element; CSS turns it into a staggered delay. */
const d = (step: number) => ({ '--d': step }) as CSSProperties;

/** One 1080×1920 canvas. Everything inside is in canvas pixels; the viewer scales it. */
export function WrappedSlide({ slide, data }: { slide: SlideModel; data: CubeWrappedData }) {
  const light = slide.theme === 'ice' || slide.theme === 'blush' || slide.theme === 'white';
  return (
    <div className={`ixw-slide ixw-${slide.theme} ixw-kind-${slide.kind} ixw-layout-${slide.n % 3}`} style={CANVAS}>
      <Shapes />
      <Ticker word={tickerWord(slide, data)} />
      <Sticker year={data.year} light={light} />
      <header className="ixw-header">
        <span className="ixw-tag">
          {String(slide.n).padStart(2, '0')} · {slide.chapter}
        </span>
        <span className="ixw-tag ixw-tag-solid">Cube #{data.cube.cube_number}</span>
      </header>
      <main className="ixw-body">
        <Body slide={slide} data={data} />
      </main>
      <footer className="ixw-footer">
        <img src={`/images/brand/iceberg-x-lockup${light ? '' : '-light'}.svg`} alt="Iceberg X" />
        <span>{data.year} Wrapped</span>
      </footer>
      <div className="ixw-grain" />
    </div>
  );
}

function tickerWord(slide: SlideModel, data: CubeWrappedData): string {
  switch (slide.kind) {
    case 'intro': return `${data.cube.first_name}’s ${data.year}`;
    case 'journey': return data.cube.level;
    case 'card': return TICKER[slide.card.id];
    case 'archetype': return data.archetype?.label ?? 'Your people';
    case 'summary': return 'Recap';
    case 'outro': return 'Good job';
  }
}

function Body({ slide, data }: { slide: SlideModel; data: CubeWrappedData }) {
  const { cube, year } = data;

  switch (slide.kind) {
    case 'intro': {
      const avatar = getAssetUrl(cube.avatar_url);
      return (
        <div className="ixw-intro">
          <div className="ixw-photo ixw-slam" style={d(1)}>
            <Avatar src={avatar} name={cube.name} />
          </div>
          <h1 className="ixw-shout">
            <span className="ixw-reveal" style={{ ...d(2), fontSize: fitSize(`${cube.first_name},`, 150, 0.7) }}><i>{cube.first_name},</i></span>
            <span className="ixw-reveal" style={d(3)}><i>this was</i></span>
            <span className="ixw-reveal" style={d(4)}><i>your <em>{year}</em></i></span>
          </h1>
          <p className="ixw-lead ixw-rise" style={d(5)}>{cube.cohort} cohort · tap to start</p>
        </div>
      );
    }

    case 'journey':
      return (
        <div className="ixw-stat">
          <p className="ixw-kicker ixw-rise" style={d(1)}>{cube.iceberger_this_year ? 'This year you became an' : 'Right now you are a'}</p>
          <p className="ixw-word ixw-slam" style={{ ...d(2), fontSize: wordSize(cube.level) }} data-v={cube.level}>{cube.level}</p>
          <p className="ixw-note ixw-rise" style={d(3)}>At Iceberg X since {memberSince(cube.member_since)}.</p>
          {cube.is_founding_cube && (
            <div className="ixw-pills" >
              <span className="ixw-pill ixw-pop" style={d(4)}>★ Founding Cube</span>
            </div>
          )}
        </div>
      );

    case 'card':
      return <CardStat card={slide.card} />;

    case 'archetype': {
      const a = data.archetype!;
      const peer = a.kind === 'peer_title';
      return (
        <div className="ixw-stat">
          <p className="ixw-kicker ixw-rise" style={d(1)}>{peer ? 'The other Cubes call you' : 'Your go-to role'}</p>
          <p className="ixw-word ixw-slam" style={{ ...d(2), fontSize: wordSize(a.label) }} data-v={a.label}>{a.label}</p>
          <p className="ixw-note ixw-rise" style={d(3)}>{peer ? RARITY_LINE[a.rarity] : (ROLE_LINE[a.key] ?? 'The role your teams counted on.')}</p>
          {peer && (
            <div className="ixw-pills">
              <span className={`ixw-pill ixw-pop ixw-rarity-${a.rarity.toLowerCase()}`} style={d(4)}>{a.rarity} peer title</span>
            </div>
          )}
        </div>
      );
    }

    case 'summary':
      return (
        <div className="ixw-summary">
          <h2 className="ixw-shout ixw-shout-sm">
            <span className="ixw-reveal" style={{ ...d(1), fontSize: fitSize(`${cube.first_name}’s`, 104, 0.7) }}><i>{cube.first_name}’s</i></span>
            <span className="ixw-reveal" style={d(2)}><i><em>{year}</em> in a nutshell</i></span>
          </h2>
          <div className="ixw-grid">
            {slide.cards.map((card, i) => {
              const c = cardCopy(card);
              return (
                <div className={`ixw-tile ixw-tile-${i % 4} ixw-pop`} style={d(3 + i * 0.5)} key={card.id}>
                  <span className="ixw-tile-value">{c.value}</span>
                  <span className="ixw-tile-label">{c.short}</span>
                </div>
              );
            })}
          </div>
          {data.archetype && (
            <p className="ixw-summary-archetype ixw-rise" style={d(3 + slide.cards.length * 0.5)}>
              aka <em>{data.archetype.label}</em>
            </p>
          )}
        </div>
      );

    case 'outro':
      return (
        <div className="ixw-intro ixw-outro">
          <img className="ixw-outro-mark ixw-slam" style={d(1)} src="/images/brand/iceberg-x-mark-light.svg" alt="" />
          <h1 className="ixw-shout">
            <span className="ixw-reveal" style={d(2)}><i>Good job,</i></span>
            <span className="ixw-reveal" style={{ ...d(3), fontSize: fitSize(`${cube.first_name}.`, 150, 0.62) }}><i><em>{cube.first_name}.</em></i></span>
          </h1>
          <p className="ixw-lead ixw-rise" style={d(4)}>Most of an iceberg is below the waterline. So was most of your {year}. We saw every bit of it, and we’re proud of you.</p>
        </div>
      );
  }
}

function CardStat({ card }: { card: WrappedCard }) {
  const copy = cardCopy(card);
  const shown = useCountUp(card.value, copy.numeric);
  const text = copy.numeric ? shown : copy.value;
  return (
    <div className="ixw-stat">
      <p className="ixw-kicker ixw-rise" style={d(1)}>{copy.kicker}</p>
      <p className={`${copy.numeric ? 'ixw-number' : 'ixw-word'} ixw-slam`} style={{ ...d(2), fontSize: copy.numeric ? numberSize(copy.value) : wordSize(copy.value) }} data-v={text}>{text}</p>
      <p className="ixw-label ixw-rise" style={d(3)}>{copy.label}</p>
      {copy.note && <p className="ixw-note ixw-rise" style={d(4)}>{copy.note}</p>}
      {copy.pills && (
        <div className="ixw-pills">
          {copy.pills.map((p, i) => (
            <span key={p} className={`ixw-pill ixw-pop ${card.id === 'badges' ? `ixw-rarity-${p.toLowerCase()}` : ''}`} style={d(5 + i * 0.4)}>{p}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function Avatar({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('');
  if (!src || failed) return <div className="ixw-avatar ixw-avatar-initials">{initials}</div>;
  return <img className="ixw-avatar" src={src} alt="" onError={() => setFailed(true)} />;
}

/** Sized by the final figure, so counting up never changes the size and 1,234 still fits. */
function numberSize(finalValue: string): number {
  const n = finalValue.length;
  return n <= 2 ? 520 : n === 3 ? 440 : n <= 5 ? 330 : 260;
}

/**
 * Big words wrap between words but a single word cannot, so the longest word
 * sets the size: "COMMUNICATOR" has to fit the 912px between the margins,
 * outlined echo included. Uppercase Manrope 800 runs about 0.7em a letter.
 */
function wordSize(text: string): number {
  const longest = Math.max(...text.split(/\s+/).map(w => w.length), 1);
  return fitSize('x'.repeat(longest), 168, 0.7);
}

/**
 * The largest size, up to `max`, at which `text` stays on one 860px line.
 * `perLetter` is the average letter width in em for that type style.
 */
function fitSize(text: string, max: number, perLetter: number): number {
  return Math.max(64, Math.min(max, Math.floor(860 / (Math.max(text.length, 1) * perLetter))));
}

/** Counts up to the value once the number has landed. */
function useCountUp(value: number, enabled: boolean): string {
  const [progress, setProgress] = useState(enabled ? 0 : 1);
  useEffect(() => {
    if (!enabled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setProgress(1);
      return;
    }
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now + 260;
      const t = Math.max(0, Math.min(1, (now - start) / 1300));
      setProgress(1 - Math.pow(1 - t, 4));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    setProgress(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, enabled]);
  return Math.round(value * progress).toLocaleString('en-GB');
}

/** A tilted band with the slide's word running through it, in outline and solid. */
function Ticker({ word }: { word: string }) {
  const items = Array.from({ length: 8 }, (_, i) => (
    <span key={i} className={i % 2 ? 'ixw-outline' : ''}>{word}</span>
  ));
  return (
    <div className="ixw-ticker" aria-hidden="true">
      <div className="ixw-ticker-track">
        {items}
        {items}
      </div>
    </div>
  );
}

/** A spinning round sticker, like the ones on a laptop lid. */
function Sticker({ year, light }: { year: number; light: boolean }) {
  return (
    <div className="ixw-sticker" aria-hidden="true">
      <svg viewBox="0 0 200 200">
        <defs>
          <path id="ixw-circle" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" />
        </defs>
        <circle cx="100" cy="100" r="98" className="ixw-sticker-disc" />
        <text>
          <textPath href="#ixw-circle">ICEBERG X • {year} WRAPPED • ICEBERG X • {year} WRAPPED •</textPath>
        </text>
      </svg>
      <img src={`/images/brand/iceberg-x-mark${light ? '-light' : ''}.svg`} alt="" />
    </div>
  );
}

/** Big flat shapes cut from the brand mark's geometry. */
function Shapes() {
  return (
    <div className="ixw-shapes" aria-hidden="true">
      <i className="ixw-blob" />
      <i className="ixw-ring" />
      <svg className="ixw-shard" viewBox="0 0 240 240">
        <path d="M0 0H140L240 100V240H100L0 140Z" />
      </svg>
    </div>
  );
}
