import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { Bold, Italic, Heading3, List, Code, Link as LinkIcon, Eye, Edit3, ImagePlus, Loader2, X, Smile } from 'lucide-react';
import { MentionTextarea } from './MentionTextarea';
import { MentionAwareLink, decodeMentions, encodeMentions, type MentionMap } from '../utils/mentions';
import { ForumPhotos } from './PhotoGallery';
import { countForumImages, MAX_FORUM_IMAGES, forumGallery, FORUM_IMAGE_TYPES, ForumImage, imageParts, isForumImage, joinImages, splitImages } from '../utils/forumImages';
import { getAssetUrl } from '../utils/assets';

export const EMOJIS = [
  ['😀', 'Grinning face'], ['😊', 'Smiling face'], ['😂', 'Laughing'], ['😍', 'Heart eyes'],
  ['😎', 'Sunglasses'], ['🤔', 'Thinking'], ['😅', 'Nervous laugh'], ['🥳', 'Party face'],
  ['👍', 'Thumbs up'], ['👏', 'Clapping'], ['🙌', 'Celebration hands'], ['🙏', 'Thanks'],
  ['❤️', 'Heart'], ['🔥', 'Fire'], ['🎉', 'Party'], ['✨', 'Sparkles'],
  ['🚀', 'Rocket'], ['💡', 'Idea'], ['💻', 'Laptop'], ['🛠️', 'Tools'],
  ['✅', 'Check mark'], ['🐛', 'Bug'], ['🎯', 'Target'], ['💪', 'Strong'],
];

interface MarkdownEditorProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  maxLength?: number;
  /** Typing "@" suggests people; mentioned names show in pink. */
  mentions?: boolean;
  /** Enables the forum's Unicode emoji picker. */
  emojiPicker?: boolean;
  /** Enables the image button and pasting images; returns the Markdown to insert. */
  onUploadImage?: (file: File) => Promise<string>;
  /** Extra toolbar buttons after the image button, such as the forum's poll button. */
  extraTools?: React.ReactNode;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value: storedValue,
  onChange: onStoredChange,
  placeholder = '',
  rows = 4,
  required = false,
  disabled = false,
  id,
  maxLength,
  mentions = false,
  emojiPicker = false,
  onUploadImage,
  extraTools
}) => {
  const [activeTab, setActiveTab] = useState<'write' | 'preview'>('write');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const linkSelection = useRef({ start: 0, end: 0, text: '' });
  const linkInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (linkOpen) linkInput.current?.focus(); }, [linkOpen]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const emojiTrigger = useRef<HTMLButtonElement>(null);
  const emojiPanel = useRef<HTMLDivElement>(null);
  const emojiSelection = useRef({ start: 0, end: 0 });
  useEffect(() => { if (emojiOpen) emojiPanel.current?.querySelector<HTMLButtonElement>('[data-emoji]')?.focus(); }, [emojiOpen]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // With images on, attached images are kept at the end of the stored body and shown as thumbnails
  // under the text, so the textarea never contains their Markdown.
  const { text: storedText, images } = onUploadImage ? splitImages(storedValue) : { text: storedValue, images: [] as string[] };
  // With mentions on, the textarea shows "@Name" while the stored body keeps "[@Name](@handle)".
  const known = useRef<MentionMap>(new Map());
  const value = mentions ? decodeMentions(storedText, known.current) : storedText;
  const [lengthError, setLengthError] = useState('');
  // Validates the complete proposed body; a person's message is never shortened to fit.
  const commit = (text: string, nextImages: string[]) => {
    const next = joinImages(mentions ? encodeMentions(text, known.current) : text, nextImages);
    if (onUploadImage && countForumImages(next) > Math.max(MAX_FORUM_IMAGES, countForumImages(storedValue))) {
      setLengthError('Attach up to ' + MAX_FORUM_IMAGES + ' images per post or reply.');
      return false;
    }
    if (maxLength !== undefined && next.length > maxLength) {
      // A picker registers the proposed name before calling onChange. Roll it back too.
      known.current = new Map();
      if (mentions) decodeMentions(storedText, known.current);
      setLengthError(`This edit exceeds the ${maxLength.toLocaleString('en-US')}-character limit including mention links and images. Your previous text is unchanged. Shorten the message before trying again.`);
      return false;
    }
    setLengthError('');
    onStoredChange(next);
    return true;
  };
  const onChange = (text: string) => commit(text, images);
  const insertEmoji = (emoji: string) => {
    const textarea = textareaRef.current;
    const text = textarea?.value ?? value;
    const start = Math.min(textarea?.selectionStart ?? emojiSelection.current.start, text.length);
    const end = Math.min(textarea?.selectionEnd ?? emojiSelection.current.end, text.length);
    if (!onChange(text.slice(0, start) + emoji + text.slice(end))) return;
    setEmojiOpen(false);
    setTimeout(() => { textarea?.focus(); textarea?.setSelectionRange(start + emoji.length, start + emoji.length); }, 0);
  };
  const fileInput = useRef<HTMLInputElement>(null);
  // An upload that finishes later must see images attached or removed in the meantime.
  const latest = useRef({ images, value, commit });
  latest.current = { images, value, commit };
  const preview = activeTab === 'preview' && onUploadImage ? forumGallery(storedValue) : null;
  const removeImage = (index: number) => { setUploadError(''); commit(value, images.filter((_, i) => i !== index)); textareaRef.current?.focus(); };
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const addImages = async (files: File[]) => {
    if (!onUploadImage || uploading || !files.length) return;
    const remaining = Math.max(0, MAX_FORUM_IMAGES - countForumImages(storedValue));
    if (files.length > remaining) {
      setUploadError('Up to ' + MAX_FORUM_IMAGES + ' images per post or reply. ' + remaining + ' slots left. No new images were uploaded.');
      return;
    }
    const input = fileInput.current;
    const form = input?.form;
    const waitForImages = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    form?.addEventListener('submit', waitForImages);
    setUploading(true);
    setUploadError('');
    try {
      const errors: string[] = [];
      for (const file of files) {
        if (input !== fileInput.current) return;
        try {
          const markdown = await onUploadImage(file);
          if (input !== fileInput.current) return;
          const draft = latest.current;
          const next = [...draft.images, markdown];
          if (draft.commit(textareaRef.current?.value ?? draft.value, next)) {
            draft.images = next;
          } else {
            errors.push(file.name + ': post limit exceeded.');
          }
        } catch (error) {
          errors.push(file.name + ': ' + (error instanceof Error ? error.message : 'Upload failed.'));
        }
      }
      if (errors.length) setUploadError('Not attached: ' + errors.join(' · '));
      if (input && (document.activeElement === document.body || document.activeElement === input)) {
        textareaRef.current?.focus({ preventScroll: true });
      }
    } finally {
      form?.removeEventListener('submit', waitForImages);
      setUploading(false);
    }
  };
  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!onUploadImage) return;
    const files = Array.from(event.clipboardData.files).filter(item => item.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    void addImages(files);
  };

  const closeLink = () => { setLinkOpen(false); textareaRef.current?.focus(); };
  const openLink = () => {
    const field = textareaRef.current;
    if (!field) return;
    linkSelection.current = { start: field.selectionStart, end: field.selectionEnd, text: field.value };
    setLinkText(field.value.slice(field.selectionStart, field.selectionEnd));
    setLinkUrl(''); setLinkError(''); setEmojiOpen(false); setLinkOpen(true);
  };
  const applyLink = () => {
    if (disabled) return;
    const raw = linkUrl.trim();
    let destination = raw;
    try {
      const parsed = new URL(/^(?:https?:)?\/\//i.test(raw) ? (raw.startsWith('//') ? 'https:' + raw : raw) : 'https://' + raw);
      if (!raw || /\s/.test(raw) || !['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) throw new Error();
      destination = parsed.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
    } catch { setLinkError('Paste a valid website URL, such as https://example.com.'); return; }
    const selection = linkSelection.current;
    const text = textareaRef.current?.value ?? value;
    if (text !== selection.text) { setLinkError('Your text changed. Close this panel and select the text again.'); return; }
    const label = (linkText.trim() || raw).replace(/([\\\[\]])/g, '\\$1');
    const replacement = '[' + label + '](' + destination + ')';
    if (!onChange(text.slice(0, selection.start) + replacement + text.slice(selection.end))) return;
    setLinkOpen(false);
    setTimeout(() => { textareaRef.current?.focus(); textareaRef.current?.setSelectionRange(selection.start + replacement.length, selection.start + replacement.length); }, 0);
  };

  const insertMarkdown = (before: string, after: string = '') => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const selectedText = text.substring(start, end);
    
    const replacement = before + (selectedText || 'text') + after;
    const newValue = text.substring(0, start) + replacement + text.substring(end);
    
    if (!onChange(newValue)) return;

    // Keep focus and select inserted text
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + (selectedText || 'text').length
      );
    }, 0);
  };

  return (
    <div className="markdown-editor w-full border border-gray-100 rounded-xl overflow-hidden bg-white shadow-subtle flex flex-col focus-within:border-magenta focus-within:ring-1 focus-within:ring-magenta/20 transition-all"
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setEmojiOpen(false); }}
      onKeyDown={event => { if (emojiOpen && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setEmojiOpen(false); emojiTrigger.current?.focus(); } }}>
      {linkOpen && <div role="group" aria-label="Insert link" className="p-3 bg-gray-50 border-b border-gray-100 flex flex-col gap-2"
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeLink(); } else if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); applyLink(); } }}>
        <label className="text-xs font-semibold">Link text<input aria-label="Link text" className="block w-full border rounded p-2" value={linkText} disabled={disabled} onChange={event => setLinkText(event.target.value)}/></label>
        <label className="text-xs font-semibold">URL<input ref={linkInput} aria-label="Link URL" type="text" inputMode="url" placeholder="https://example.com" className="block w-full border rounded p-2" value={linkUrl} disabled={disabled} onChange={event => setLinkUrl(event.target.value)}/></label>
        {linkError && <p role="alert" className="text-xs text-red-600">{linkError}</p>}
        <div className="flex gap-2"><button type="button" aria-label="Insert link" disabled={disabled} className="text-sm font-bold text-magenta" onClick={applyLink}>Insert link</button><button type="button" aria-label="Cancel link" onClick={closeLink}>Cancel</button></div>
      </div>}
      {/* Editor Toolbar Header */}
      <div className="markdown-editor-toolbar bg-gray-50 border-b border-gray-100 px-3.5 py-1.5 flex items-center justify-between gap-4 flex-wrap">
        
        {/* Formatting Actions (only visible in write tab) */}
        <div className={`markdown-editor-formatting flex items-center gap-1 transition-opacity duration-200 ${activeTab === 'write' ? 'opacity-100' : 'opacity-30 pointer-events-none'}`}>
          <button
            type="button"
            onClick={() => insertMarkdown('**', '**')}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            title="Bold (**text**)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          
          <button
            type="button"
            onClick={() => insertMarkdown('*', '*')}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            title="Italic (*text*)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => insertMarkdown('### ', '')}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            title="Heading (### text)"
          >
            <Heading3 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-gray-200 mx-1"></div>

          <button
            type="button"
            onClick={() => insertMarkdown('- ', '')}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            title="List (- item)"
          >
            <List className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => insertMarkdown('`', '`')}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            title="Inline Code (`code`)"
          >
            <Code className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={openLink}
            disabled={disabled}
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            title="Add link" aria-label="Add link" aria-expanded={linkOpen}
          >
            <LinkIcon className="w-3.5 h-3.5" />
          </button>

          {emojiPicker && <button ref={emojiTrigger} type="button" aria-label="Add emoji" aria-expanded={emojiOpen}
            disabled={disabled || activeTab !== 'write'} title="Add emoji"
            className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
            onClick={() => { const field = textareaRef.current; emojiSelection.current = { start: field?.selectionStart ?? value.length, end: field?.selectionEnd ?? value.length }; setEmojiOpen(open => !open); }}>
            <Smile className="w-3.5 h-3.5"/>
          </button>}
          {onUploadImage && <>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={disabled || uploading}
              className="p-1.5 hover:bg-gray-200/60 rounded text-gray-500 hover:text-gray-900 transition-colors"
              title={'Add up to ' + MAX_FORUM_IMAGES + ' images (PNG, JPEG, WEBP or GIF, up to 5 MB each).'}
              aria-label="Add image"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={FORUM_IMAGE_TYPES}
              className="hidden"
              onChange={event => { const files = Array.from(event.target.files || []); event.target.value = ''; void addImages(files); }}
            />
          </>}
          {extraTools}
        </div>

        {/* Tab Selector */}
        <div className="flex bg-gray-200/60 p-0.5 rounded-lg text-xs font-bold text-gray-600 self-end">
          <button
            type="button"
            onClick={() => setActiveTab('write')}
            className={`flex items-center gap-1 px-3 py-1 rounded-md transition-all ${
              activeTab === 'write'
                ? 'bg-white text-magenta shadow-sm'
                : 'hover:text-gray-900'
            }`}
          >
            <Edit3 className="w-3 h-3" />
            <span>Write</span>
          </button>
          
          <button
            type="button"
            onClick={() => { setActiveTab('preview'); setEmojiOpen(false); setLinkOpen(false); }}
            className={`flex items-center gap-1 px-3 py-1 rounded-md transition-all ${
              activeTab === 'preview'
                ? 'bg-white text-magenta shadow-sm'
                : 'hover:text-gray-900'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {(uploading || uploadError) && <p role={uploadError ? 'alert' : 'status'} className={`break-words px-3.5 py-1.5 text-[11px] font-semibold border-b border-gray-100 ${uploadError ? 'text-red-600 bg-red-50' : 'text-gray-500 bg-gray-50'}`}>{uploadError || 'Uploading images…'}</p>}
      {lengthError && <p role="alert" className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50">{lengthError}</p>}

      {/* Editor Body */}
      {emojiPicker && emojiOpen && <div ref={emojiPanel} role="group" aria-label="Emoji picker" className="border-b border-gray-100 bg-gray-50 px-3.5 py-2">
        <div className="flex items-center justify-between mb-1"><span className="text-xs font-semibold text-gray-600">Add an emoji</span>
          <button type="button" aria-label="Close emoji picker" className="p-1 rounded hover:bg-gray-200" onClick={() => { setEmojiOpen(false); emojiTrigger.current?.focus(); }}><X size={16}/></button></div>
        <div className="grid grid-cols-6 sm:grid-cols-8 gap-1">{EMOJIS.map(([emoji, name]) => <button key={name} data-emoji type="button"
          disabled={disabled} aria-label={`Insert ${name} emoji`} title={name} onClick={() => insertEmoji(emoji)}
          className="h-9 rounded-lg text-xl hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-magenta">{emoji}</button>)}</div>
      </div>}
      <div className="relative min-h-[140px] bg-white flex flex-col">
        {activeTab === 'write' && mentions ? (
          <MentionTextarea
            ref={textareaRef}
            id={id}
            required={required && !images.length}
            rows={rows}
            maxLength={maxLength}
            placeholder={placeholder}
            value={value}
            onChange={onChange}
            mentionNames={[...known.current.keys()]}
            onMention={(name, handle) => known.current.set(name, handle)}
            onPaste={handlePaste}
            disabled={disabled}
            className="w-full h-full min-h-[140px] p-4 outline-none resize-y text-xs font-semibold text-gray-800 placeholder-gray-400 border-0 focus:ring-0 focus:outline-none"
          />
        ) : activeTab === 'write' ? (
          <textarea
            ref={textareaRef}
            id={id}
            required={required && !images.length}
            rows={rows}
            maxLength={maxLength}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={handlePaste}
            disabled={disabled}
            className="w-full h-full min-h-[140px] p-4 outline-none resize-y text-xs font-semibold text-gray-800 placeholder-gray-400 border-0 focus:ring-0 focus:outline-none"
          />
        ) : (
          <div className="w-full h-full min-h-[140px] p-4 overflow-y-auto max-h-[400px] border-0 select-text">
            {storedValue.trim() ? (
              <div className="markdown markdown-body text-xs font-semibold text-gray-800">
                <ReactMarkdown skipHtml components={{ ...(mentions ? { a: MentionAwareLink } : {}), ...(onUploadImage ? { img: ForumImage } : {}) }}>{preview?.text ?? storedValue}</ReactMarkdown>
                {preview && <ForumPhotos photos={preview.photos}/>}
              </div>
            ) : (
              <p className="text-gray-400 text-xs italic">Nothing to preview. Start typing in the Write tab.</p>
            )}
          </div>
        )}
      </div>
      {activeTab === 'write' && (images.length > 0 || uploading) && <ul className="markdown-editor-attachments flex overflow-x-auto gap-2 px-3.5 py-2.5 border-t border-gray-100 bg-gray-50" aria-label="Attached images">
        {images.map((markdown, index) => {
          const image = imageParts(markdown);
          const src = image && isForumImage(image.src) ? getAssetUrl(image.src) || image.src : '';
          const label = image?.alt || `Image ${index + 1}`;
          return <li key={`${index}-${markdown}`} className="relative shrink-0">
            {src ? <img src={src} alt={label} className="h-20 w-20 rounded-lg border border-gray-200 bg-white object-cover"/> : <span className="flex h-20 w-20 items-center justify-center rounded-lg border border-gray-200 bg-white p-1 text-center text-[10px] text-gray-500 break-all">{label}</span>}
            <button type="button" onClick={() => removeImage(index)} disabled={disabled} aria-label={`Remove image: ${label}`} title="Remove image"
              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gray-900 text-white shadow hover:bg-magenta">
              <X className="h-3 w-3"/>
            </button>
          </li>;
        })}
        {uploading && <li className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white" aria-label="Uploading image"><Loader2 className="h-4 w-4 animate-spin text-gray-400"/></li>}
      </ul>}
    </div>
  );
};
