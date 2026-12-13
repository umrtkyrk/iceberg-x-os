import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  slides: ReactNode[];
  label?: string;
}

/** Native scrolling keeps touch gestures and trackpads independent of the outer feed. */
export function PhotoGallery({ slides, label = 'Photos' }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const last = slides.length - 1;
  const move = (step: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: (index + step) * el.clientWidth });
  };

  if (slides.length === 1) return <div className="talk-gallery">
    <div className="talk-gallery-slide is-single">{slides[0]}</div>
  </div>;

  return <div className="talk-gallery" role="group" aria-roledescription="carousel" aria-label={label}
    onClick={event => event.stopPropagation()}
    onKeyDown={event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    }}>
    <div className="talk-gallery-track" ref={track} tabIndex={0} aria-label="Use arrow keys to browse photos"
      onScroll={({ currentTarget: el }) => {
        if (el.clientWidth) setIndex(Math.max(0, Math.min(last, Math.round(el.scrollLeft / el.clientWidth))));
      }}>
      {slides.map((slide, i) => <div className="talk-gallery-slide" key={i} aria-hidden={i !== index}
        ref={el => { if (el) el.toggleAttribute('inert', i !== index); }}>{slide}</div>)}
    </div>
    <span className="talk-gallery-count" aria-live="polite" aria-atomic="true">{index + 1} / {slides.length}</span>
    <button type="button" className="talk-gallery-prev" aria-label="Previous photo" disabled={!index} onClick={() => move(-1)}><ChevronLeft size={21}/></button>
    <button type="button" className="talk-gallery-next" aria-label="Next photo" disabled={index === last} onClick={() => move(1)}><ChevronRight size={21}/></button>
    {slides.length <= 9 && <div className="talk-gallery-dots" aria-hidden="true">
      {slides.map((_, i) => <span key={i} className={i === index ? 'is-current' : ''}/>)}
    </div>}
  </div>;
}

export function ForumPhotos({ photos, topicUrl }: { photos: { src: string; alt: string }[]; topicUrl?: string }) {
  return <PhotoGallery key={photos.map(photo => photo.src).join('|')} slides={photos.map(({ src, alt }, i) => {
    const image = <img src={src} alt={alt || 'Photo ' + (i + 1)} loading="lazy" draggable={false}/>;
    return topicUrl
      ? <Link key={i} to={topicUrl}>{image}</Link>
      : <a key={i} href={src} target="_blank" rel="noopener noreferrer">{image}</a>;
  })}/>;
}
