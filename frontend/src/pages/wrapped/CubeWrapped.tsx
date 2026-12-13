import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { API_BASE, api } from '../../utils/api';
import { SECONDS, buildSlides } from './copy';
import type { CubeWrappedData } from './types';
import { CANVAS, WrappedSlide } from './WrappedSlide';
import './wrapped.css';

/**
 * /x/:cubeNumber/wrapped — a Cube's year as a full-screen story. Public and
 * made to be shared; the Cube or staff can hide it.
 */
export function CubeWrapped() {
  const { cubeNumber = '' } = useParams();
  const [params] = useSearchParams();
  const year = params.get('year');
  const [state, setState] = useState<CubeWrappedData | 'missing' | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState(null);
    api
      .get<CubeWrappedData>(`/wrapped/${encodeURIComponent(cubeNumber)}${year ? `?year=${encodeURIComponent(year)}` : ''}`)
      .then(data => !cancelled && setState(data))
      .catch(() => !cancelled && setState('missing'));
    return () => {
      cancelled = true;
    };
  }, [cubeNumber, year]);

  if (state === null) return <div className="ixw-page theme-fixed" />;
  if (state === 'missing') {
    return (
      <Message>
        This Wrapped isn’t available. It may have been turned off by its Cube.
      </Message>
    );
  }
  if (!state.enough) {
    return (
      <Message>
        {state.cube.first_name}’s {state.year} Wrapped is still being written. Come back after a few more missions.
      </Message>
    );
  }
  return <Viewer data={state} onVisibility={hidden => setState({ ...state, hidden })} />;
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="ixw-page ixw-message theme-fixed">
      <img src="/images/brand/iceberg-x-lockup-light.svg" alt="Iceberg X" />
      <p>{children}</p>
      <Link to="/">Iceberg X</Link>
    </div>
  );
}

/** Tap right / left (or swipe) to move, press and hold to pause; ← → and space on a keyboard. */
function Viewer({ data, onVisibility }: { data: CubeWrappedData; onVisibility: (hidden: boolean) => void }) {
  const slides = useMemo(() => buildSlides(data), [data]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [round, setRound] = useState(0); // remounts slides on replay so the animations run again
  const [notice, setNotice] = useState<string | null>(null);
  const slide = slides[index]!;
  const last = index === slides.length - 1;

  const go = useCallback((delta: number) => setIndex(i => Math.max(0, Math.min(slides.length - 1, i + delta))), [slides.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === ' ') {
        e.preventDefault();
        setPaused(p => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  useEffect(() => {
    document.title = `${data.cube.name} · ${data.year} at Iceberg X`;
  }, [data.cube.name, data.year]);

  useEffect(() => setNotice(null), [index]);

  const press = useRef<{ x: number; y: number; at: number; left: number; width: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    press.current = { x: e.clientX, y: e.clientY, at: performance.now(), left: box.left, width: box.width };
    setHeld(true);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setHeld(false);
    const p = press.current;
    press.current = null;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? 1 : -1);
    if (performance.now() - p.at > 350) return; // that was a hold
    go(e.clientX - p.left < p.width / 3 ? -1 : 1);
  };

  const replay = () => {
    setIndex(0);
    setPaused(false);
    setRound(r => r + 1);
  };

  const shareUrl = `${window.location.origin}/x/${data.cube.cube_number}/wrapped`;
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `${data.cube.name}’s ${data.year} at Iceberg X`, url: shareUrl });
      } catch {
        /* closed by the user */
      }
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    setNotice('Link copied');
  };

  const storyImage = useStoryImage(data, last && !data.hidden);
  const shareImage = async () => {
    try {
      const done = await storyImage.share();
      if (done) setNotice('Tip: on Instagram, add a link sticker with your Wrapped’s address.');
    } catch {
      setNotice('Could not get the image. Try again in a moment.');
    }
  };

  const toggleHidden = async () => {
    try {
      const res = await api.patch<{ hidden: boolean }>(`/wrapped/${data.cube.cube_number}/visibility`, { hidden: !data.hidden });
      onVisibility(res.hidden);
      setNotice(res.hidden ? 'Hidden. Only you and staff can see it.' : 'Public again. Anyone with the link can watch it.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not change it.');
    }
  };

  const stop = (e: React.PointerEvent) => e.stopPropagation();

  return (
    <div className={`ixw-page ixw-backdrop-${slide.theme} theme-fixed`}>
      {data.hidden && <div className="ixw-banner">Hidden: only you and staff can see this Wrapped.</div>}
      <FitStage
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null;
          setHeld(false);
        }}
        canvas={<WrappedSlide key={`${round}-${index}`} slide={slide} data={data} />}
      >
        <div className={`ixw-progress ${['ice', 'blush', 'white'].includes(slide.theme) ? 'ixw-on-light' : ''}`}>
          {slides.map((s, i) => (
            <span key={i} className={i < index ? 'done' : i === index ? (last ? 'current' : 'current playing') : ''}>
              {/* The current bar is the clock: holding or space pauses it, and when it fills the story moves on. */}
              <i
                key={`${round}-${index}-${i}`}
                style={i === index && !last ? { animationDuration: `${SECONDS[s.kind]}s`, animationPlayState: paused || held ? 'paused' : 'running' } : undefined}
                onAnimationEnd={
                  i === index && !last
                    ? e => {
                        // Move on only when the bar really ran its time. Any
                        // setting that shortens it (reduced motion, a user
                        // stylesheet) would otherwise skip every slide.
                        if (e.elapsedTime >= SECONDS[s.kind] - 0.25) go(1);
                      }
                    : undefined
                }
              />
            </span>
          ))}
        </div>

        {last && (
          <div className="ixw-actions" onPointerDown={stop} onPointerUp={stop}>
            {notice && <p className="ixw-notice">{notice}</p>}
            {data.hidden ? (
              <div className="ixw-buttons">
                <button onClick={replay}>Watch again</button>
              </div>
            ) : (
              <>
                <div className="ixw-buttons">
                  <button className="ixw-primary" onClick={share}>
                    Share link
                  </button>
                  <button onClick={shareImage}>{storyImage.canShareFiles ? 'Share image' : 'Save image'}</button>
                </div>
                <button className="ixw-link" onClick={replay}>
                  Watch again
                </button>
              </>
            )}
            {data.can_manage && (
              <button className="ixw-link" onClick={toggleHidden}>
                {data.hidden ? 'Make my Wrapped public' : 'Hide my Wrapped'}
              </button>
            )}
            <Link className="ixw-link" to={`/x/${data.cube.cube_number}`}>
              See {data.cube.first_name}’s profile
            </Link>
          </div>
        )}
      </FitStage>
    </div>
  );
}

/**
 * The 1080×1920 story picture (backend story.png), fetched once the last slide
 * is up. Phones that can share files open the share sheet with it, straight to
 * Instagram or WhatsApp; everything else downloads it.
 *
 * Safari only opens the share sheet straight from a tap, so the picture is
 * fetched ahead of the tap; a tap that had to wait for it may be refused, and
 * the next one works.
 */
function useStoryImage(data: CubeWrappedData, enabled: boolean) {
  const n = data.cube.cube_number;
  const name = `iceberg-x-wrapped-${data.year}-cube-${n}.png`;
  const pending = useRef<Promise<File> | null>(null);

  const load = useCallback(() => {
    pending.current ??= fetch(`${API_BASE}/wrapped/${encodeURIComponent(n)}/story.png?year=${data.year}`)
      .then(res => {
        if (!res.ok || res.headers.get('content-type') !== 'image/png') throw new Error('No image');
        return res.blob();
      })
      .then(blob => new File([blob], name, { type: 'image/png' }))
      .catch(e => {
        pending.current = null;
        throw e;
      });
    return pending.current;
  }, [n, data.year, name]);

  useEffect(() => {
    if (enabled) load().catch(() => undefined);
  }, [enabled, load]);

  const canShareFiles = useMemo(() => {
    try {
      return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] });
    } catch {
      return false;
    }
  }, []);

  /** Shares or saves the picture; false when the person closed the share sheet. */
  const share = async (): Promise<boolean> => {
    const file = await load();
    if (canShareFiles && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return false;
        // NotAllowedError: the tap went stale while the picture loaded. Saving still works.
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  };

  return { canShareFiles, share };
}

/** Scales the 1080×1920 canvas to fit the screen; `children` sit on top of it, unscaled. */
function FitStage({
  canvas,
  children,
  ...handlers
}: {
  canvas: ReactNode;
  children: ReactNode;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.35);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const style = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const h = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      setScale(Math.min(w / CANVAS.width, h / CANVAS.height));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="ixw-stage" ref={ref}>
      <div
        className="ixw-frame"
        style={{ width: CANVAS.width * scale, height: CANVAS.height * scale }}
        onContextMenu={e => e.preventDefault()}
        {...handlers}
      >
        <div className="ixw-scale" style={{ transform: `scale(${scale})` }}>
          {canvas}
        </div>
        {children}
      </div>
    </div>
  );
}
