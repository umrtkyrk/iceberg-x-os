import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { ArrowLeft, BarChart3, Repeat2, Send, Bookmark, BookOpen, CheckCircle2, ChevronDown, ChevronUp, Clock, Coffee, Flame, Hand, Hash, LayoutGrid, LifeBuoy, Link2, LockKeyhole, Megaphone, MessageCircle, MessageCircleQuestion, Minus, Pencil, Pin, Plus, Rocket, Search, Shield, Trash2, Flag, Bell, BellOff, SlidersHorizontal, X, Lightbulb, type LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../utils/api';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { AuthorIdentity, ForumSignature, CategoryManager, ContextFields, ForumPreferences, PortalAvatar, type Author, type Category, type Viewer, type ForumContext } from './ForumPortal';
import { forumLocation, forumPageParams, forumReadStatus, forumListParams, forumSearchParams } from './forumModel';
import { MentionAwareLink, mentionOverhead, mentionsToText } from '../../utils/mentions';
import { ForumPhotos } from '../../components/PhotoGallery';
import { ForumImage, forumGallery, firstForumImage, splitImages, stripImages, uploadForumImage } from '../../utils/forumImages';
import { ForumLikeButton } from './ForumLikers';
import { PostMenu, SendSheet } from './ForumPostMenu';
import { AudienceBadge, AudienceFields, audienceFromTopic, audiencePayload, audienceProblem, publicAudience, type AudienceDraft, type TopicAudience } from './ForumAudience';
import { ForumChat } from './ForumChat';
import { PrivateRoomsButton } from './ForumChatUnread';
import { PollCard, PollEditor, emptyPoll, pollPayload, pollProblem, type Poll, type PollDraft } from './ForumPoll';
import './talks.css';

interface Post { poll?: Poll | null; id: string; body: string; author: Author | null; created_at: string; updated_at: string; liked?: boolean; like_count?: number; deleted?: boolean }
/** A top-level comment and its replies (one level deep, like YouTube). */
interface ThreadComment extends Post { replies: Post[] }
/** Stored mention for the person being replied to, in the same format the editor writes. */
const mentionOf = (author: Author) => `[@${author.name.replace(/[[\]\n]/g, '').trim().slice(0, 80)}](@${author.cube_number && /^\d{1,6}$/.test(author.cube_number) ? `cube-${author.cube_number}` : `user-${author.id}`}) `;
interface Topic extends Post { visibility?: string; audience?: TopicAudience | null; edited?: boolean; poll?: Poll | null; has_poll?: boolean; reposted?: boolean; repost_count?: number; reposted_by?: { id: string; name: string }[]; context?: { edited_at?: string | null; quest: { id: string; title: string } | null; mission: { id: string; title: string } | null } | null; accepted_reply_id: string | null; title: string; category_id: string; category?: Category; locked: boolean; pinned: boolean; last_activity_at: string; states: { saved: boolean; following: boolean; read_at?: string }[]; _count?: { replies: number } }
interface TopicList { topics: Topic[]; pinnedCount: number; total: number; pageSize: number }
interface Thread { page: number; acceptedReply?: Post | null; topic: Topic; replies: ThreadComment[]; total: number; comment_count?: number; pageSize: number }
interface Report { id: string; topic_id: string; reply_id: string | null; reason: string; reporter: Author | null; topic: { title: string; body: string; deleted_at: string | null }; reply?: { body: string; deleted_at: string | null } | null }
interface ReportList { reports: Report[]; total: number; pageSize: number }
interface Stats { topics: number; replies: number; solved: number; contributors: { author: Author; topics: number }[]; unanswered: { id: string; title: string; category_id: string; created_at: string; author: Author | null }[] }
const emptyStats: Stats = { topics: 0, replies: 0, solved: 0, contributors: [], unanswered: [] };
interface Editor { kind: 'create' | 'topic' | 'reply'; id?: string; title: string; body: string; category: string; quest?: string; mission?: string; poll?: PollDraft | null; audience?: AudienceDraft }
const date = (value: string) => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });
const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
function ago(value: string) {
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const unit = units.find(([, size]) => Math.abs(seconds) >= size);
  return unit ? relative.format(Math.round(seconds / unit[1]), unit[0]) : 'just now';
}
// A plain-text teaser for feed cards that keeps line breaks; formatting is shown only on the topic page.
const preview = (text: string) => mentionsToText(stripImages(text)).replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`~[\]()!-]/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
const emptyList: TopicList = { topics: [], pinnedCount: 0, total: 0, pageSize: 20 };

function readPinPreference(key: string) {
  try { return localStorage.getItem(key) === 'true'; }
  catch { return false; }
}
const hints: Record<string, string> = {
  announcements: 'State the scope and date of the announcement and what Cubes are expected to do.',
  introductions: 'Hi! I am…\n\nWhat I am into:\nWhat I am learning right now:\nWhat I would like to work on together:',
  help: 'What am I trying to do?\n\nThe error I get:\n\nWhat I tried:\n\nRelevant code (no secrets or passwords):',
  showcase: 'What my project is for:\n\nWhat I finished this week:\n\nWhere I am stuck:\n\nWhat I would like feedback on:',
  resources: 'Resource name and link:\n\nWhat does it cover?\n\nWho is it useful for?\n\nMy notes:',
  ideas: 'My idea:\n\nWho would this help?\n\nA small first step:\n\nWhat do you think?',
  lounge: 'Start the conversation: a recommendation, a question or a small story from your day…',
};
const communityStyle: Record<string, { icon: LucideIcon; color: string }> = {
  announcements: { icon: Megaphone, color: '#e6007e' },
  introductions: { icon: Hand, color: '#f59e0b' },
  help: { icon: LifeBuoy, color: '#0ea5e9' },
  showcase: { icon: Rocket, color: '#8b5cf6' },
  resources: { icon: BookOpen, color: '#10b981' },
  ideas: { icon: Lightbulb, color: '#d97706' },
  lounge: { icon: Coffee, color: '#f97316' },
};
function CommunityIcon({ id, size = 24 }: { id?: string; size?: number }) {
  const style = communityStyle[id || ''] || { icon: Hash, color: '#6b7280' };
  const Icon = style.icon;
  return <span className="talk-community-icon" style={{ width: size, height: size, background: style.color }} aria-hidden="true"><Icon size={Math.round(size * 0.55)}/></span>;
}
/** A feed teaser clamped to a few lines, with "Show more" only when the text is actually cut off. */
function FeedSnippet({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || expanded) return;
    const measure = () => setClamped(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);
  return <>
    <p ref={ref} className={`talk-snippet ${expanded ? 'is-expanded' : ''}`}>{text}</p>
    {(clamped || expanded) && <button type="button" className="talk-show-more" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : 'Show more'}</button>}
  </>;
}
function Markdown({ text }: { text: string }) {
  const gallery = forumGallery(text);
  return <>
    <div className="markdown"><ReactMarkdown skipHtml components={{ img: ForumImage, a: MentionAwareLink }}>{gallery?.text ?? text}</ReactMarkdown></div>
    {gallery && <ForumPhotos photos={gallery.photos}/>}
  </>;
}

function FeedPhotos({ topic }: { topic: Topic }) {
  const gallery = forumGallery(topic.body);
  const topicUrl = '/forum?topic=' + encodeURIComponent(topic.id);
  if (gallery) return <ForumPhotos photos={gallery.photos} topicUrl={topicUrl}/>;
  const cover = firstForumImage(topic.body);
  return cover && <Link className="talk-feed-image" to={topicUrl} tabIndex={-1} aria-hidden="true"><img src={cover.src} alt="" loading="lazy"/></Link>;
}

export default function Forum() {
  const { user } = useAuth();
  const staff = user?.role === 'ADMIN' || user?.role === 'MENTOR';
  const [params, setParams] = useSearchParams();
  // `konu` is the pre-English parameter still present in older notification links.
  const location = forumLocation(params);
  const topicId = location.topic, replyId = location.reply;
  const questFilter = params.get('quest') || '', missionFilter = params.get('mission') || '';
  const categoryId = params.get('category') || '';
  const view = params.get('view') || 'all';
  const query = params.get('q') || '';
  const sort = params.get('sort') === 'newest' ? 'newest' : 'active';
  const page = location.page;
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [context, setContext] = useState<ForumContext | null>(null);
  const [preferences, setPreferences] = useState(false);
  const [showFilters, setShowFilters] = useState(!!(questFilter || missionFilter));
  const [shareUrl, setShareUrl] = useState('');
  const [replyPoll, setReplyPoll] = useState<PollDraft | null>(null), [inlinePoll, setInlinePoll] = useState<PollDraft | null>(null);
  const [sendTarget, setSendTarget] = useState<{ url: string; title: string; topic?: { id: string; reposted: boolean }; restricted?: boolean } | null>(null), [moveOpen, setMoveOpen] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [list, setList] = useState<TopicList>(emptyList);
  const pinKey = 'forum.hidePinned.' + user?.id;
  const [pinPreference, setPinPreference] = useState(() => ({ key: pinKey, hidden: readPinPreference(pinKey) }));
  if (pinPreference.key !== pinKey) setPinPreference({ key: pinKey, hidden: readPinPreference(pinKey) });
  const hidePinned = pinPreference.hidden;
  const togglingPins = useRef(false);
  const [thread, setThread] = useState<Thread | null>(null);
  const [reports, setReports] = useState<ReportList>({ reports: [], total: 0, pageSize: 20 });
  const [stats, setStats] = useState<Stats>(emptyStats);
  const [statsStatus, setStatsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [search, setSearch] = useState(query);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const keepMessage = useRef(false);
  const scrolledReply = useRef('');
  const expandedTopic = useRef('');
  const [reply, setReply] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [reportTarget, setReportTarget] = useState<{ reply_id?: string } | null>(null);
  const [reason, setReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Threads whose replies are shown, and the inline reply box (the comment being answered and its thread).
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [replyBox, setReplyBox] = useState<{ root: string; target: Post } | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const pageHeading = useRef<HTMLHeadingElement>(null);
  // Group message links belong to the group view and do not change the feed.
  const locationKey = (() => { const key = new URLSearchParams(params); key.delete('room'); key.delete('message'); return key.toString(); })();

  useEffect(() => { setSearch(query); }, [query]);
  useEffect(() => {
    setEditor(null); setReportTarget(null); setDeleteTarget(null); setReply(''); setShareUrl(''); setPreferences(false); setCollapsed(new Set());
    setReplyBox(null); setReplyDraft('');
    if (!topicId || topicId !== expandedTopic.current) { setExpanded(new Set()); expandedTopic.current = topicId || ''; }
    if (keepMessage.current) keepMessage.current = false;
    else setMessage('');
  }, [locationKey]);
  useEffect(() => {
    let current = true;
    const keepPinFocus = togglingPins.current;
    togglingPins.current = false;
    if (!keepPinFocus) setList(emptyList);
    setLoading(true); setError(''); setThread(null); setReports({ reports: [], total: 0, pageSize: 20 });
    const request = new URLSearchParams({ page: String(page), sort });
    if (hidePinned) request.set('hidePinned', 'true');
    if (questFilter) request.set('quest', questFilter);
    if (missionFilter) request.set('mission', missionFilter);
    if (categoryId) request.set('category', categoryId);
    if (query) request.set('q', query);
    if (['saved', 'following', 'unanswered', 'solved'].includes(view)) request.set('view', view);
    async function load() {
      try {
        const [nextCategories, nextViewer, data] = await Promise.all([
          api.get<Category[]>('/forum/categories'),
          api.get<Viewer>('/forum/me/profile'),
          topicId ? api.get<Thread>(`/forum/topics/${encodeURIComponent(topicId)}?${new URLSearchParams({ page: String(page), ...(replyId ? { reply: replyId } : {}) })}`)
            : view === 'reports' ? api.get<ReportList>(`/forum/reports?page=${page}`)
              : !['index', 'profile', 'categories', 'rooms'].includes(view) || categoryId || query ? api.get<TopicList>(`/forum/topics?${request}`) : Promise.resolve(null),
        ]);
        if (!current) return;
        setCategories(nextCategories); setViewer(nextViewer);
        if (topicId) setThread(data as Thread);
        else if (view === 'reports') setReports(data as ReportList);
        else setList((data as TopicList | null) || emptyList);
      } catch (err) { if (current) { setList(emptyList); setError(err instanceof Error ? err.message : 'The forum could not be loaded.'); } }
      finally { if (current) { setLoading(false); if (!keepPinFocus && !document.activeElement?.matches('input, textarea, select, summary')) pageHeading.current?.focus(); } }
    }
    void load();
    return () => { current = false; };
  }, [locationKey, revision, user?.id, hidePinned]);
  // Sidebar statistics are best-effort; a failure here must not hide the main content.
  useEffect(() => {
    let current = true;
    setStatsStatus('loading');
    api.get<Stats>('/forum/stats')
      .then(next => { if (current && next) { setStats(next); setStatsStatus('ready'); } })
      .catch(() => { if (current) setStatsStatus('error'); });
    return () => { current = false; };
  }, [revision, user?.id]);

  useEffect(() => {
    let current = true;
    api.get<ForumContext>('/forum/context').then(data => { if (current) setContext(data); }).catch(() => { if (current) setContext(null); });
    return () => { current = false; };
  }, [user?.id, revision]);
  useEffect(() => {
    const key = topicId && replyId ? `${topicId}:${replyId}` : '';
    if (!key) { scrolledReply.current = ''; return; }
    if (!loading && thread && scrolledReply.current !== key) {
      // A reply inside a thread is only in the page once its thread is open.
      const root = thread.replies.find(comment => comment.replies.some(child => child.id === replyId));
      if (root && !expanded.has(root.id)) { setExpanded(prev => new Set(prev).add(root.id)); return; }
      const target = document.getElementById('reply-' + replyId);
      if (target) {
        scrolledReply.current = key;
        target.focus(); target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }, [loading, thread, topicId, replyId, expanded]);

  useEffect(() => {
    if (editor) document.getElementById(editor.kind === 'reply' ? 'live-editor' : 'forum-topic-title')?.focus();
  }, [editor?.kind, editor?.id]);
  const go = (values: Record<string, string> = {}) => { if (!busyRef.current) setParams(values); };
  const navigateAfterMutate = (values: Record<string, string> = {}) => {
    const nextKey = new URLSearchParams(values).toString();
    if (nextKey !== locationKey) { keepMessage.current = true; setParams(values); return true; }
    return false;
  };
  const openTopic = (id: string, targetReply?: string | null) => go({ topic: id, ...(targetReply ? { reply: targetReply } : {}) });
  const changePage = (next: number) => go(forumPageParams(params, next));
  const togglePinnedPosts = () => {
    if (busyRef.current || loading || !user) return;
    togglingPins.current = true;
    setPinPreference({ key: pinKey, hidden: !hidePinned });
    try { localStorage.setItem(pinKey, String(!hidePinned)); } catch { /* Keep the in-memory preference. */ }
    if (page > 1) setParams(forumListParams(params, {}), { replace: true });
  };
  async function mutate(action: () => Promise<boolean | void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(''); setMessage('');
    try { const navigated = await action(); if (!navigated) setRevision(n => n + 1); }
    catch (err) { setError(err instanceof Error ? err.message : 'The action could not be completed. Your text has been kept.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const community = categories.find(c => c.id === (thread?.topic.category_id || categoryId));
  const feeds: [string, string, LucideIcon][] = [['all', 'Home', Flame], ['index', 'All communities', LayoutGrid], ['unanswered', 'Unanswered', MessageCircleQuestion], ['solved', 'Solved', CheckCircle2], ['saved', 'Saved', Bookmark], ['following', 'Following', Bell], ['profile', 'Forum profile', Pencil], ...(user?.role === 'ADMIN' ? [['categories', 'Manage communities', LayoutGrid] as [string, string, LucideIcon]] : []), ...(staff ? [['reports', 'Moderation', Shield] as [string, string, LucideIcon]] : [])];
  const feedTitle = feeds.find(([key]) => key === view)?.[1] || 'Home';
  const title = thread?.topic.title || (topicId ? 'Topic' : (categoryId && community?.name) || (query ? 'Search results' : feedTitle));
  const isListing = !topicId && !['reports', 'profile', 'categories'].includes(view) && (view !== 'index' || !!categoryId || !!query);
  const filterCount = Number(!!questFilter) + Number(!!missionFilter);
  const activeFilters = [
    ...(categoryId ? [{ key: 'category', label: community?.name || 'Community' }] : []),
    ...(query ? [{ key: 'q', label: 'Search: ' + query }] : []),
    ...(questFilter ? [{ key: 'quest', label: context?.quests.find(q => q.id === questFilter)?.title || 'Linked quest' }] : []),
    ...(missionFilter ? [{ key: 'mission', label: context?.missions.find(m => m.id === missionFilter)?.title || 'Linked mission' }] : []),
  ];
  const canPost = !!viewer?.can_post;
  const canCreate = canPost && categories.some(c => !c.staff_only || staff);
  const total = topicId ? thread?.total || 0 : view === 'reports' ? reports.total : list.total;
  const currentPage = topicId ? thread?.page || page : page;
  const pageSize = topicId ? thread?.pageSize || 20 : view === 'reports' ? reports.pageSize : list.pageSize;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const topicPath = thread ? `/forum/topics/${encodeURIComponent(thread.topic.id)}` : '';
  const startTopic = () => { const category = community && (!community.staff_only || staff) ? community.id : categories.find(c => !c.staff_only)?.id || categories[0]?.id || ''; setEditor({ kind: 'create', title: '', body: '', category, audience: publicAudience(), quest: questFilter, mission: missionFilter }); setReportTarget(null); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const toggleCollapsed = (id: string) => setCollapsed(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const toggleState = (key: 'saved' | 'following', topic: Topic) => void mutate(async () => { await api.put(`/forum/topics/${encodeURIComponent(topic.id)}/state`, { [key]: !topic.states?.[0]?.[key] }); });
  // Likes update in place instead of reloading the page, and roll back if the request fails.
  const likePending = useRef(new Set<string>());
  const applyLike = (id: string, liked: boolean, count: number) => {
    const patch = <T extends Post>(post: T): T => post.id === id ? { ...post, liked, like_count: count } : post;
    setList(prev => ({ ...prev, topics: prev.topics.map(patch) }));
    setThread(prev => prev && { ...prev, topic: patch(prev.topic), replies: prev.replies.map(comment => ({ ...patch(comment), replies: comment.replies.map(patch) })), acceptedReply: prev.acceptedReply && patch(prev.acceptedReply) });
  };
  const toggleLike = async (post: Post, topicId: string, isReply: boolean) => {
    if (!canPost || likePending.current.has(post.id)) return;
    likePending.current.add(post.id);
    const liked = !post.liked, before = post.like_count || 0;
    applyLike(post.id, liked, Math.max(0, before + (liked ? 1 : -1)));
    try {
      const path = `/forum/topics/${encodeURIComponent(topicId)}${isReply ? `/replies/${encodeURIComponent(post.id)}` : ''}/like`;
      const result = await api.put<{ liked: boolean; like_count: number }>(path, { liked });
      applyLike(post.id, result.liked, result.like_count);
    } catch (err) {
      applyLike(post.id, !!post.liked, before);
      setError(err instanceof Error ? err.message : 'The like could not be saved.');
    } finally { likePending.current.delete(post.id); }
  };
  // Poll votes update existing cards without clearing the feed or moving focus.
  const pollPending = useRef(false);
  const pollLocation = useRef(locationKey); pollLocation.current = locationKey;
  const votePoll = async (path: string, option_ids: string[]) => {
    if (!canPost || busy || pollPending.current) return;
    pollPending.current = true; setBusy(true); setError('');
    const location = locationKey;
    try {
      const poll = await api.put<Poll>(path, { option_ids });
      if (pollLocation.current !== location) return;
      const patch = <T extends Post>(post: T): T => post.poll?.id === poll.id ? { ...post, poll } : post;
      setList(prev => ({ ...prev, topics: prev.topics.map(patch) }));
      setThread(prev => prev && { ...prev, topic: patch(prev.topic), replies: prev.replies.map(comment => ({ ...patch(comment), replies: comment.replies.map(patch) })), acceptedReply: prev.acceptedReply && patch(prev.acceptedReply) });
    } catch (err) { if (pollLocation.current === location) setError(err instanceof Error ? err.message : 'The vote could not be saved.'); }
    finally { pollPending.current = false; setBusy(false); }
  };
  const likeButton = (post: Post, topicId: string, isReply: boolean, title: string) => <ForumLikeButton topicId={topicId} replyId={isReply ? post.id : undefined} liked={!!post.liked} count={post.like_count || 0} canLike={canPost} label={title} onToggle={() => void toggleLike(post, topicId, isReply)}/>;
  const topicUrl = (id: string, replyId?: string) => new URL('/forum?topic=' + encodeURIComponent(id) + (replyId ? '&reply=' + encodeURIComponent(replyId) : ''), window.location.origin).href;
  const copyLink = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setShareUrl(''); setMessage('Link copied to clipboard.'); }
    catch { setShareUrl(url); setMessage('Copy the link below.'); }
  };
  const share = (topic: Topic) => setSendTarget({ url: topicUrl(topic.id), title: topic.title,
    topic: canPost && topic.author?.id !== user?.id && (topic.visibility || 'PUBLIC') === 'PUBLIC' ? { id: topic.id, reposted: !!topic.reposted } : undefined,
    restricted: (topic.visibility || 'PUBLIC') !== 'PUBLIC' });
  const toggleRepost = async () => {
    const target = sendTarget?.topic; if (!target) return;
    try {
      const result = await api.put<{ reposted: boolean }>(`/forum/topics/${encodeURIComponent(target.id)}/repost`, { reposted: !target.reposted });
      setSendTarget(current => current?.topic ? { ...current, topic: { ...current.topic, reposted: result.reposted } } : current);
      setRevision(n => n + 1);
    } catch (err) { setError(err instanceof Error ? err.message : 'The repost could not be saved.'); }
  };
  const sendButton = (onClick: () => void, label: string) => <button type="button" className="talk-pill" aria-label={`Send ${label}`} title="Send" onClick={onClick}><Send size={16}/></button>;
  const repostLine = (topic: Topic) => {
    const total = topic.repost_count || 0;
    if (!total) return null;
    const others = (topic.reposted_by || []).filter(person => person.id !== user?.id);
    const lead = topic.reposted ? 'You' : others[0]?.name || 'Someone';
    const rest = total - 1;
    return <p className="talk-repost-line"><Repeat2 size={13}/>{lead}{rest > 0 ? ` and ${rest} ${rest === 1 ? 'other' : 'others'}` : ''} reposted</p>;
  };

  const submitEditor = (event: FormEvent) => { event.preventDefault(); if (!editor) return; void mutate(async () => {
    // The confirmation is set only after the request succeeds, so a failed save never reports success.
    if (editor.kind === 'create') { const created = await api.post<{ id: string }>('/forum/topics', { title: editor.title, body: editor.body, category_id: editor.category, quest_id: editor.quest || null, mission_id: editor.mission || null, poll: editor.poll ? pollPayload(editor.poll) : null, ...(editor.audience ? audiencePayload(editor.audience) : {}) }); setEditor(null); setMessage('Your post has been saved.'); return navigateAfterMutate({ topic: created.id }); }
    await api.patch(editor.kind === 'topic' ? topicPath : `${topicPath}/replies/${editor.id}`, { title: editor.title, body: editor.body, ...(editor.kind === 'topic' ? { quest_id: editor.quest || null, mission_id: editor.mission || null, ...(editor.audience ? audiencePayload(editor.audience) : {}) } : {}) });
    setEditor(null); setMessage('Your post has been saved.');
  }); };
  const editorForm = (current: Editor) => <form className="talk-card talk-form" onSubmit={submitEditor}>{current.kind === 'create' && <h2>Create a post</h2>}<fieldset disabled={busy || loading}>
    {current.kind === 'create' && <label>Community<select value={current.category} onChange={event => setEditor({ ...current, category: event.target.value })}>{categories.filter(c => !c.staff_only || staff).map(c => <option key={c.id} value={c.id}>c/{c.id} · {c.name}</option>)}</select></label>}
    {current.kind !== 'reply' && <label>Title<input id="forum-topic-title" required maxLength={160} value={current.title} onChange={event => setEditor({ ...current, title: event.target.value })} placeholder="A title that clearly describes the topic"/></label>}
    <label htmlFor="live-editor">Body</label><MarkdownEditor key={current.id || current.kind} id="live-editor" mentions emojiPicker maxLength={current.kind === 'reply' ? 5000 : 10000} onUploadImage={uploadForumImage} required disabled={busy} value={current.body} onChange={body => setEditor(prev => prev && { ...prev, body })}
      extraTools={current.kind === 'create' && <button type="button" className={`p-1.5 rounded transition-colors ${current.poll ? 'bg-magenta/10 text-magenta' : 'text-gray-500 hover:bg-gray-200/60 hover:text-gray-900'}`} disabled={busy} aria-pressed={!!current.poll} aria-label={current.poll ? 'Remove poll' : 'Add a poll'} title={current.poll ? 'Remove poll' : 'Add a poll'}
        onClick={() => setEditor({ ...current, poll: current.poll ? null : emptyPoll() })}><BarChart3 className="w-3.5 h-3.5"/></button>} placeholder={hints[current.category] || 'What would you like to share?'} rows={8}/>
    {current.kind !== 'reply' && <details className="forum-optional-context" open={!!(current.quest || current.mission) || undefined}><summary>Link a quest or mission <span>Optional</span></summary><ContextFields context={context} quest={current.quest || ''} mission={current.mission || ''} onChange={(quest, mission) => setEditor({ ...current, quest, mission })}/></details>}
    {current.kind !== 'reply' && current.audience && user && <AudienceFields value={current.audience} disabled={busy} userId={user.id} onChange={audience => setEditor({ ...current, audience })}/>}
    {current.kind === 'create' && current.poll && <PollEditor idPrefix="forum-poll" value={current.poll} disabled={busy} onChange={poll => setEditor({ ...current, poll })} onRemove={() => setEditor({ ...current, poll: null })}/>}
    {current.poll && pollProblem(current.poll) && <p className="talk-hint" role="status">{pollProblem(current.poll)}</p>}
    <div className="talk-form-actions"><button type="button" className="talk-btn is-ghost" onClick={() => setEditor(null)}>Cancel</button><button className="talk-btn is-primary" disabled={!current.body.trim() || (current.kind !== 'reply' && !current.title.trim()) || (!!current.poll && !!pollProblem(current.poll)) || (!!current.audience && !!audienceProblem(current.audience))}>{busy ? 'Saving…' : current.kind === 'create' ? 'Post' : 'Save'}</button></div>
  </fieldset></form>;
  const reportForm = <form className="talk-card talk-form" onSubmit={event => { event.preventDefault(); void mutate(async () => { await api.post(`${topicPath}/reports`, { ...reportTarget, reason }); setReportTarget(null); setMessage('Thanks — the moderators will take a look.'); }); }}><label>Why are you reporting this?<textarea required minLength={10} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Briefly explain the problem."/></label><div className="talk-form-actions"><button type="button" className="talk-btn is-ghost" disabled={busy} onClick={() => setReportTarget(null)}>Cancel</button><button className="talk-btn is-primary" disabled={busy || reason.trim().length < 10}>Report</button></div></form>;
  const deleteConfirm = (target: string) => deleteTarget === target && <div className="talk-card talk-danger" role="alert"><p>Remove this post from the discussion? Its history will be retained for moderation.</p><div className="talk-form-actions"><button className="talk-btn is-ghost" disabled={busy} onClick={() => setDeleteTarget(null)}>Cancel</button><button className="talk-btn is-danger" disabled={busy} onClick={() => void mutate(async () => { await api.delete(target); setDeleteTarget(null); setMessage('The post has been deleted.'); if (target === topicPath) return navigateAfterMutate({}); })}>Delete</button></div></div>;
  // Replying opens a box under that comment. Answering a reply starts with an @mention of its author, as on YouTube.
  const startReply = (post: Post, root: string) => {
    if (replyBox?.target.id === post.id) { document.getElementById('live-inline-reply')?.focus(); return; }
    setReplyBox({ root, target: post });
    setReplyDraft(post.id !== root && post.author && post.author.id !== user?.id ? mentionOf(post.author) : '');
    setExpanded(prev => new Set(prev).add(root));
  };
  const replyForm = (root: string, target: Post) => <form className="talk-inline-reply" onSubmit={event => { event.preventDefault(); void mutate(async () => {
    const created = await api.post<{ id: string }>(`${topicPath}/replies`, { body: replyDraft, parent_id: target.id, poll: inlinePoll ? pollPayload(inlinePoll) : null });
    setReplyBox(null); setReplyDraft(''); setInlinePoll(null); setExpanded(prev => new Set(prev).add(root)); setMessage('Your reply has been posted.');
    return navigateAfterMutate({ topic: thread!.topic.id, reply: created.id });
  }); }}>
    <PortalAvatar author={viewer?.author || null} size={24}/>
    <div>
      <label htmlFor="live-inline-reply" className="sr-only">Reply to {target.author?.name || 'this comment'}</label>
      <MarkdownEditor key={target.id} id="live-inline-reply" mentions emojiPicker maxLength={5000} onUploadImage={uploadForumImage} required={!inlinePoll} disabled={busy} value={replyDraft} onChange={setReplyDraft} placeholder="Add a reply…" rows={2}
        extraTools={<button type="button" className={`p-1.5 rounded transition-colors ${inlinePoll ? 'bg-magenta/10 text-magenta' : 'text-gray-500 hover:bg-gray-200/60 hover:text-gray-900'}`} disabled={busy} aria-pressed={!!inlinePoll} aria-label={inlinePoll ? 'Remove poll' : 'Add a poll'} title={inlinePoll ? 'Remove poll' : 'Add a poll'} onClick={() => setInlinePoll(inlinePoll ? null : emptyPoll())}><BarChart3 className="w-3.5 h-3.5"/></button>}/>
      {inlinePoll && <PollEditor idPrefix="inline-poll" value={inlinePoll} disabled={busy} onChange={setInlinePoll} onRemove={() => setInlinePoll(null)}/>}
      {inlinePoll && pollProblem(inlinePoll) && <p className="talk-hint" role="status">{pollProblem(inlinePoll)}</p>}
      <div className="talk-form-actions"><button type="button" className="talk-btn is-ghost" disabled={busy} onClick={() => { setReplyBox(null); setReplyDraft(''); setInlinePoll(null); }}>Cancel</button><button className="talk-btn is-primary" disabled={busy || (inlinePoll ? !!pollProblem(inlinePoll) : !replyDraft.trim())}>{busy ? 'Posting…' : 'Reply'}</button></div>
    </div>
  </form>;
  const ownItems = (post: Post, first: boolean) => [
    { label: 'Edit', icon: <Pencil size={15}/>, hidden: !(canPost && post.author?.id === user?.id && !thread?.topic.locked), disabled: busy,
      onClick: () => { setEditor({ kind: first ? 'topic' : 'reply', id: post.id, title: thread?.topic.title || '', body: post.body, category: thread?.topic.category_id || '', quest: thread?.topic.context?.quest?.id, mission: thread?.topic.context?.mission?.id, ...(first && thread ? { audience: audienceFromTopic(thread.topic) } : {}) }); setReportTarget(null); } },
    { label: 'Report', icon: <Flag size={15}/>, hidden: post.author?.id === user?.id, disabled: busy, onClick: () => { setReportTarget(first ? {} : { reply_id: post.id }); setReason(''); setEditor(null); } },
    { label: 'Delete', icon: <Trash2 size={15}/>, danger: true, hidden: !(post.author?.id === user?.id || staff), disabled: busy, onClick: () => setDeleteTarget(first ? topicPath : `${topicPath}/replies/${post.id}`) },
  ];
  const stateItems = (topic: Topic) => [
    { label: topic.states?.[0]?.saved ? 'Unsave' : 'Save', icon: <Bookmark size={15}/>, disabled: busy, onClick: () => toggleState('saved', topic) },
    { label: topic.states?.[0]?.following ? 'Unfollow' : 'Follow', icon: topic.states?.[0]?.following ? <BellOff size={15}/> : <Bell size={15}/>, disabled: busy, onClick: () => toggleState('following', topic) },
    { label: 'Copy link', icon: <Link2 size={15}/>, onClick: () => void copyLink(topicUrl(topic.id)) },
  ];
  const contextLinks = (topic: Topic) => <div className="forum-context-links">{topic.context?.quest && <Link to="/quests">Quest · {topic.context.quest.title}</Link>}{topic.context?.mission && <Link to={`/missions/${topic.context.mission.id}`}>Mission · {topic.context.mission.title}</Link>}</div>;
  const flairs = (topic: Topic) => <>
    <AudienceBadge visibility={topic.visibility} audience={topic.audience}/>
    {topic.pinned && <span className="talk-flair is-pinned"><Pin size={11}/>Pinned</span>}
    {topic.locked && <span className="talk-flair"><LockKeyhole size={11}/>Locked</span>}
    {topic.accepted_reply_id && <span className="talk-flair is-solved"><CheckCircle2 size={11}/>Solved</span>}
  </>;
  /** A top-level comment (with `replies`) or, when `root` is given, a reply inside that comment's thread. */
  const renderComment = (post: Post & { replies?: Post[] }, root?: string) => {
    const accepted = thread?.topic.accepted_reply_id === post.id;
    const hidden = collapsed.has(post.id);
    const threadId = root || post.id;
    const children = post.replies || [];
    const open = expanded.has(post.id);
    const toggleThread = () => setExpanded(prev => { const next = new Set(prev); if (next.has(post.id)) next.delete(post.id); else next.add(post.id); return next; });
    const threadToggle = !root && children.length > 0 && <button type="button" className="talk-thread-toggle" aria-expanded={open} onClick={toggleThread}>
      {open ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}{open ? 'Hide replies' : `${children.length} ${children.length === 1 ? 'reply' : 'replies'}`}</button>;
    const threadList = !root && open && children.length > 0 && <ol className="talk-replies" aria-label={`Replies to ${post.author?.name || 'this comment'}`}>{children.map(child => renderComment(child, post.id))}</ol>;
    if (post.deleted) return <li className="talk-comment is-removed" key={post.id} id={`reply-${post.id}`} tabIndex={-1}>
      <div className="talk-comment-rail"><PortalAvatar author={null} size={root ? 24 : 28}/></div>
      <div className="talk-comment-body"><p className="talk-hint">This comment was deleted.</p>{threadToggle}{threadList}</div>
    </li>;
    return <li className={`talk-comment ${accepted ? 'is-accepted' : ''} ${root ? 'is-reply' : ''}`} key={post.id} id={`reply-${post.id}`} tabIndex={-1}>
      <div className="talk-comment-rail">
        <PortalAvatar author={post.author} size={root ? 24 : 28}/>
        <button className="talk-thread-line" aria-label={hidden ? 'Expand comment' : 'Collapse comment'} aria-expanded={!hidden} onClick={() => toggleCollapsed(post.id)}/>
      </div>
      <div className="talk-comment-body">
        <div className="talk-meta"><AuthorIdentity author={post.author}/>
          {post.author?.id && post.author.id === thread?.topic.author?.id && <span className="talk-op-tag">OP</span>}
          <span>·</span><time dateTime={post.created_at} title={date(post.created_at)}>{ago(post.created_at)}</time>{post.updated_at !== post.created_at && <span title={date(post.updated_at)}>· edited</span>}
          {hidden && <button className="talk-expand" onClick={() => toggleCollapsed(post.id)}><Plus size={12}/></button>}
          {!hidden && <PostMenu label={`comment by ${post.author?.name || 'a Cube'}`} items={[
            { label: accepted ? 'Unmark answer' : 'Accept answer', icon: <CheckCircle2 size={15}/>, hidden: !(canPost && thread?.topic.category_id === 'help' && thread.topic.author?.id === user?.id && !thread.topic.locked), disabled: busy,
              onClick: () => void mutate(async () => { await api.put(`${topicPath}/answer`, { reply_id: accepted ? null : post.id }); }) },
            { label: 'Copy link', icon: <Link2 size={15}/>, hidden: !thread, onClick: () => { if (thread) void copyLink(topicUrl(thread.topic.id, post.id)); } },
            { label: 'Collapse', icon: <Minus size={15}/>, onClick: () => toggleCollapsed(post.id) },
            ...ownItems(post, false),
          ]}/>}
        </div>
        {!hidden && <ForumSignature author={post.author}/>}
        {!hidden && <>
          {accepted && <p className="talk-accepted"><CheckCircle2 size={14}/>Accepted answer</p>}
          {editor?.kind === 'reply' && editor.id === post.id ? editorForm(editor) : post.body && <Markdown text={post.body}/>}
          {post.poll && thread && <PollCard poll={post.poll} busy={busy} canVote={canPost && !thread.topic.locked} onVote={option_ids => void votePoll(`${topicPath}/replies/${encodeURIComponent(post.id)}/poll/vote`, option_ids)}/>}
          <div className="talk-actions">
            {thread && likeButton(post, thread.topic.id, true, 'comment')}
            {canPost && !thread?.topic.locked && <button className="talk-pill" disabled={busy} aria-expanded={replyBox?.target.id === post.id} onClick={() => startReply(post, threadId)}><MessageCircle size={14}/>Reply</button>}
            {thread && sendButton(() => setSendTarget({ url: topicUrl(thread.topic.id, post.id), title: `Comment by ${post.author?.name || 'a Cube'} on “${thread.topic.title}”` }), 'comment')}
          </div>
          {reportTarget?.reply_id === post.id && reportForm}
          {deleteConfirm(`${topicPath}/replies/${post.id}`)}
          {replyBox?.target.id === post.id && replyForm(threadId, post)}
          {threadToggle}
          {threadList}
        </>}
      </div>
    </li>;
  };
  const pagination = (pages > 1 || currentPage > 1) && <nav className="talk-pagination" aria-label="Pages">
    <button className="talk-btn is-ghost" disabled={busy || currentPage <= 1} onClick={() => changePage(currentPage - 1)}>Previous</button>
    <span>Page {currentPage} of {pages}</span>
    <button className="talk-btn is-ghost" disabled={busy || currentPage >= pages} onClick={() => changePage(currentPage + 1)}>Next</button>
  </nav>;

  const statsNotice = <p className="talk-hint" role="status">{statsStatus === 'loading' ? 'Loading community activity…' : 'Community activity is unavailable.'}{statsStatus === 'error' && <button className="talk-pill" disabled={busy} onClick={() => setRevision(n => n + 1)}>Retry</button>}</p>;
  const saveProfile = (value: { badge_ids: string[]; signature: string }) => void mutate(async () => {
    await api.put('/forum/me/profile', value); setPreferences(false); setMessage('Your forum profile has been saved.');
  });
  if (view === 'rooms' && !topicId) return <div className="cube-forum talk-forum talk-chat-page"><button type="button" className="talk-btn is-ghost" onClick={() => go({})}>← Back to forum</button><ForumChat key={user?.id} userId={user?.id || ''} canPost={!!viewer?.can_post} isCube={user?.role === 'CUBE'}/></div>;
  return <div className="cube-forum talk-forum" aria-busy={loading || busy}>
    <div className="talk-room-entry"><PrivateRoomsButton userId={user?.id || ''} onClick={() => go({ view: 'rooms' })}/></div>
    <nav className="talk-mobile-nav" aria-label="Mobile forum navigation">
      <label>Browse<select aria-label="Browse forum" value={topicId ? '__topic' : view === 'all' && activeFilters.length ? '__filtered' : view} disabled={busy} onChange={e => go(e.target.value === 'all' ? {} : { view: e.target.value })}>{topicId && <option value="__topic" disabled>Discussion</option>}{!topicId && view === 'all' && !!activeFilters.length && <option value="__filtered" disabled>Filtered</option>}{feeds.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Community<select aria-label="Choose community" value={categoryId} disabled={busy || loading} onChange={e => go(forumListParams(params, { category: e.target.value, view: 'all' }))}><option value="">All communities</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    </nav>
    <nav className="talk-nav" aria-label="Forum navigation">
      <ul>{feeds.map(([key, label, Icon]) => <li key={key}><button disabled={busy} aria-current={!topicId && !categoryId && !query && view === key ? 'page' : undefined} className={!topicId && !categoryId && !query && view === key ? 'selected' : ''} onClick={() => go(key === 'all' ? {} : { view: key })}><Icon size={18}/>{label}</button></li>)}</ul>
      <h2>Communities</h2>
      <ul>{categories.map(category => <li key={category.id}><button disabled={busy} className={community?.id === category.id && !query ? 'selected' : ''} aria-current={categoryId === category.id ? 'page' : undefined} onClick={() => go(forumListParams(params, { category: category.id, view: 'all' }))}><CommunityIcon id={category.id} size={26}/><span className="talk-community-name">{category.name}</span><small className="talk-nav-count">{category._count?.topics || 0}</small></button></li>)}</ul>
    </nav>

    <main className="talk-main">
      <div className="talk-topbar">
        <form className="talk-search" role="search" onSubmit={event => { event.preventDefault(); go(forumSearchParams(params, search, thread?.topic.category_id)); }}><Search size={16} aria-hidden="true"/><label htmlFor="forum-search" className="sr-only">Search the forum</label><input id="forum-search" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} placeholder={community ? `Search in ${community.name}` : 'Search discussions, questions, ideas…'}/>{search && <button type="button" className="talk-search-clear" aria-label="Clear search" onClick={() => { setSearch(''); go(forumListParams(params, { q: undefined })); }}><X size={16}/></button>}</form>
        {!['reports', 'profile', 'categories'].includes(view) && canCreate && <button className="talk-btn is-primary" disabled={busy || loading} onClick={startTopic}><Plus size={16}/>Create post</button>}
      </div>

      {thread ? <button className="talk-back" disabled={busy} onClick={() => go({ category: thread.topic.category_id })}><ArrowLeft size={16}/>c/{thread.topic.category_id}</button>
        : community && categoryId ? <header className="talk-community-head">
          <CommunityIcon id={community.id} size={56}/>
          <div><h1 ref={pageHeading} tabIndex={-1}>{community.name}</h1><p>c/{community.id}</p></div>
        </header>
          : <header className="talk-heading"><div><span className="talk-eyebrow">Cube Forum</span><h1 ref={pageHeading} tabIndex={-1} className="talk-title">{title}</h1>{isListing && !query && <p>{view === 'all' ? 'Questions, project logs and shared discoveries.' : view === 'unanswered' ? 'A little help can move someone forward.' : view === 'saved' ? 'Your reading list, ready when you are.' : view === 'following' ? 'Conversations you are keeping up with.' : 'Solutions shared by the community.'}</p>}</div>{isListing && !loading && <span className="talk-result-count">{list.total} {list.total === 1 ? 'discussion' : 'discussions'}</span>}</header>}
      {thread && <h1 ref={pageHeading} tabIndex={-1} className="sr-only">{title}</h1>}
      {!thread && query && <p className="talk-hint">{list.total} {list.total === 1 ? 'result' : 'results'} for “{query}”</p>}

      {isListing && <>
        <div className="talk-feed-toolbar"><div className="talk-sort" role="group" aria-label="Sort topics">
          <button aria-pressed={sort === 'active'} className={sort === 'active' ? 'selected' : ''} disabled={busy} onClick={() => go(forumListParams(params, { sort: 'active' }))}><Flame size={15}/>Recently active</button>
          <button aria-pressed={sort === 'newest'} className={sort === 'newest' ? 'selected' : ''} disabled={busy} onClick={() => go(forumListParams(params, { sort: 'newest' }))}><Clock size={15}/>Newest</button>
        </div>
          {list.pinnedCount > 0 && <button type="button" className={`talk-filter-toggle talk-pin-toggle ${hidePinned ? 'is-on' : ''}`}
            aria-expanded={!hidePinned} aria-disabled={loading || busy} onClick={togglePinnedPosts}>
            <Pin size={14} aria-hidden="true"/>
            {hidePinned ? 'Show pinned posts' : 'Hide pinned posts'} <span>{list.pinnedCount}</span>
            {hidePinned ? <ChevronDown size={14}/> : <ChevronUp size={14}/>}
          </button>}
          <button className={`talk-filter-toggle ${showFilters || filterCount ? 'is-on' : ''}`} aria-expanded={showFilters} aria-controls="forum-context-filters" disabled={busy} onClick={() => setShowFilters(v => !v)}><SlidersHorizontal size={15}/>Filters{filterCount > 0 && <span>{filterCount}</span>}</button></div>
        {showFilters && <div className="forum-context-filter" id="forum-context-filters"><label>Quest<select value={questFilter} disabled={busy} onChange={e => go(forumListParams(params, { quest: e.target.value }))}><option value="">All quests</option>{questFilter && !context?.quests.some(q => q.id === questFilter) && <option value={questFilter}>Linked quest</option>}{context?.quests.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}</select></label><label>Mission<select value={missionFilter} disabled={busy} onChange={e => go(forumListParams(params, { mission: e.target.value }))}><option value="">All missions</option>{missionFilter && !context?.missions.some(m => m.id === missionFilter) && <option value={missionFilter}>Linked mission</option>}{context?.missions.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>{!context && <p className="talk-hint">Portal filters could not be loaded.</p>}</div>}
        {!!activeFilters.length && <div className="talk-filter-chips" aria-label="Active filters">{activeFilters.map(filter => <button key={filter.key} disabled={busy} aria-label={'Remove filter: ' + filter.label} onClick={() => go(forumListParams(params, { [filter.key]: undefined }))}>{filter.label}<X size={12}/></button>)}<button className="talk-clear-filters" disabled={busy} onClick={() => go(forumListParams(params, { q: undefined, category: undefined, quest: undefined, mission: undefined }))}>Clear filters</button></div>}
      </>}
      {!loading && viewer && !canPost && <p className="talk-notice">Your portal account has read-only forum access.</p>}
      {error && <div className="talk-card talk-danger" role="alert"><p>{error}</p><div className="talk-form-actions"><button className="talk-btn is-ghost" disabled={busy} onClick={() => setRevision(n => n + 1)}>Reload</button></div></div>}
      {message && <p className="talk-notice" role="status">{message}</p>}
      {sendTarget && <SendSheet url={sendTarget.url} title={sendTarget.title} restricted={sendTarget.restricted} repost={sendTarget.topic ? { reposted: sendTarget.topic.reposted, onToggle: toggleRepost } : null} onClose={() => setSendTarget(null)} onDone={text => setMessage(text)}/>}
      {shareUrl && <label className="talk-card talk-share-link">Link<input readOnly value={shareUrl} onFocus={e => e.currentTarget.select()}/></label>}
      {editor?.kind === 'create' && editorForm(editor)}

      {(preferences || (!topicId && view === 'profile')) && viewer && <ForumPreferences key={viewer.author?.id + '-' + revision} viewer={viewer} busy={busy} onSave={saveProfile} onCancel={() => { setPreferences(false); if (view === 'profile') go(); }}/>}
      {!topicId && view === 'categories' && user?.role === 'ADMIN' && <CategoryManager categories={categories} busy={busy} onSave={(category, existing) => void mutate(async () => { if (existing) await api.patch('/forum/categories/' + encodeURIComponent(category.id), category); else await api.post('/forum/categories', category); setMessage('Community saved.'); })} onRemove={id => void mutate(async () => { await api.delete('/forum/categories/' + encodeURIComponent(id)); setMessage('Community removed.'); })}/>}
      {loading ? <div className="talk-loading" role="status"><span className="sr-only">Loading discussions…</span>{[0, 1, 2].map(n => <div className="talk-card talk-skeleton" aria-hidden="true" key={n}><i/><b/><span/><span/></div>)}</div> : thread ? <>
        <article className="talk-card talk-post">
          <PostMenu label="this post" items={[
            ...stateItems(thread.topic),
            ...ownItems(thread.topic, true),
            { label: thread.topic.locked ? 'Unlock' : 'Lock', icon: <LockKeyhole size={15}/>, hidden: !staff, disabled: busy, onClick: () => void mutate(async () => { await api.patch(`${topicPath}/moderation`, { locked: !thread.topic.locked, pinned: thread.topic.pinned }); }) },
            { label: thread.topic.pinned ? 'Unpin' : 'Pin', icon: <Pin size={15}/>, hidden: user?.role !== 'ADMIN', disabled: busy, onClick: () => void mutate(async () => { await api.patch(`${topicPath}/moderation`, { locked: thread.topic.locked, pinned: !thread.topic.pinned }); }) },
            { label: 'Move to community', icon: <LayoutGrid size={15}/>, hidden: !staff, disabled: busy, onClick: () => setMoveOpen(true) },
          ]}/>
          {repostLine(thread.topic)}
          <p className="talk-meta"><CommunityIcon id={thread.topic.category_id} size={24}/><button disabled={busy} onClick={() => go({ category: thread.topic.category_id })}><strong>c/{thread.topic.category_id}</strong></button><span>·</span><time dateTime={thread.topic.created_at} title={date(thread.topic.created_at)}>{ago(thread.topic.created_at)}</time></p>
          <div className="talk-meta is-sub"><AuthorIdentity author={thread.topic.author}/>{thread.topic.edited && <span title={date(thread.topic.context?.edited_at || thread.topic.updated_at)}>· edited</span>}</div>
          <ForumSignature author={thread.topic.author}/>
          <h2 className="talk-post-title">{thread.topic.title}</h2>
          <div className="talk-flairs">{flairs(thread.topic)}</div>{contextLinks(thread.topic)}
          {editor?.kind === 'topic' ? editorForm(editor) : <Markdown text={thread.topic.body}/>}
          {thread.topic.poll && <PollCard poll={thread.topic.poll} busy={busy} canVote={canPost && !thread.topic.locked} onVote={option_ids => void votePoll(`${topicPath}/poll/vote`, option_ids)}/>}
          <div className="talk-actions">
            {likeButton(thread.topic, thread.topic.id, false, 'post')}
            <button type="button" className="talk-pill" aria-label={`${thread.comment_count ?? thread.total} comments · write a comment`} onClick={() => document.getElementById('live-reply')?.focus()}><MessageCircle size={16}/>{thread.comment_count ?? thread.total}</button>
            {sendButton(() => share(thread.topic), 'post')}
          </div>
          {staff && moveOpen && <label className="forum-move">Move to community<select aria-label="Move to community" value={thread.topic.category_id} disabled={busy} onChange={e => void mutate(async () => { await api.patch(`${topicPath}/moderation`, { locked: thread.topic.locked, pinned: thread.topic.pinned, category_id: e.target.value }); setMessage('Topic moved.'); })}>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          {reportTarget && !reportTarget.reply_id && reportForm}
          {deleteConfirm(topicPath)}
        </article>

        {!canPost ? null : thread.topic.locked ? <p className="talk-notice"><LockKeyhole size={14}/>This topic is locked. New comments cannot be posted.</p> : <form className="talk-composer" onSubmit={event => { event.preventDefault(); void mutate(async () => { const created = await api.post<{ id: string }>(`${topicPath}/replies`, { body: reply, poll: replyPoll ? pollPayload(replyPoll) : null }); setReply(''); setReplyPoll(null); setMessage('Your comment has been posted.'); return navigateAfterMutate({ topic: thread.topic.id, reply: created.id }); }); }}>
          <label htmlFor="live-reply" className="talk-reply-label">Join the conversation</label><MarkdownEditor key={thread.topic.id} id="live-reply" mentions emojiPicker maxLength={5000} onUploadImage={uploadForumImage} required={!replyPoll} disabled={busy} value={reply} onChange={setReply} placeholder="Join the conversation"
            extraTools={<button type="button" className={`p-1.5 rounded transition-colors ${replyPoll ? 'bg-magenta/10 text-magenta' : 'text-gray-500 hover:bg-gray-200/60 hover:text-gray-900'}`} disabled={busy} aria-pressed={!!replyPoll} aria-label={replyPoll ? 'Remove poll' : 'Add a poll'} title={replyPoll ? 'Remove poll' : 'Add a poll'} onClick={() => setReplyPoll(replyPoll ? null : emptyPoll())}><BarChart3 className="w-3.5 h-3.5"/></button>}/>
          {replyPoll && <PollEditor idPrefix="reply-poll" value={replyPoll} disabled={busy} onChange={setReplyPoll} onRemove={() => setReplyPoll(null)}/>}
          {replyPoll && pollProblem(replyPoll) && <p className="talk-hint" role="status">{pollProblem(replyPoll)}</p>}
          <div className="talk-form-actions"><small>{mentionsToText(splitImages(reply).text).length}/{5000 - mentionOverhead(reply) - (reply.length - splitImages(reply).text.length)}</small><button className="talk-btn is-primary" disabled={busy || (replyPoll ? !!pollProblem(replyPoll) : !reply.trim())}>{busy ? 'Posting…' : 'Comment'}</button></div>
        </form>}

        {!thread.total && <p className="talk-empty">No comments yet. Be the first to share what you think.</p>}
        <ol className="talk-comments">
          {thread.acceptedReply && !thread.replies.some(post => post.id === thread.acceptedReply?.id || post.replies.some(child => child.id === thread.acceptedReply?.id)) && renderComment(thread.acceptedReply)}
          {thread.replies.map(comment => renderComment(comment))}
        </ol>
      </> : topicId || ['profile', 'categories'].includes(view) ? null : view === 'reports' ? <section className="talk-feed">
        {reports.reports.map(report => <article className="talk-card" key={report.id}><h3 className="talk-card-title">{report.topic?.title || 'Deleted topic'}{report.topic?.deleted_at ? ' (Deleted topic)' : report.reply?.deleted_at ? ' (Deleted comment)' : ''}</h3><p className="talk-hint">Reported by <b>{report.reporter?.name || 'Unknown Cube'}</b>: {report.reason}</p><blockquote className="talk-quote"><Markdown text={report.reply?.body || report.topic?.body || ''}/></blockquote><div className="talk-form-actions">{!report.topic?.deleted_at && <button className="talk-btn is-ghost" onClick={() => openTopic(report.topic_id, report.reply?.deleted_at ? null : report.reply_id)}>{report.reply_id && !report.reply?.deleted_at ? 'Open comment' : 'Open topic'}</button>}<button className="talk-btn is-primary" disabled={busy} onClick={() => void mutate(async () => { await api.patch(`/forum/reports/${report.id}`, {}); setMessage('The report has been closed.'); })}>Mark reviewed</button></div></article>)}
        {!reports.total && <p className="talk-empty">There are no reports waiting for review.</p>}
      </section> : view === 'index' && !categoryId && !query ? <section className="talk-feed">
        {categories.map(category => <article className="talk-card talk-community-card" key={category.id}>
          <CommunityIcon id={category.id} size={44}/>
          <div>
            <button className="talk-card-title" onClick={() => go({ category: category.id })}>{category.name}</button>
            <p className="talk-meta is-sub">c/{category.id} · {category._count?.topics || 0} topics · {category.reply_count || 0} comments{category.staff_only && ' · Mentors & Admins post here'}</p>
            <p className="talk-snippet">{category.description}</p>{category.topics?.[0] && <button className="talk-hint" onClick={() => openTopic(category.topics[0].id)}>Latest: {category.topics[0].title} · {ago(category.topics[0].last_activity_at)}</button>}
          </div>
          <button className="talk-btn is-ghost" onClick={() => go({ category: category.id })}>View</button>
        </article>)}
        {!categories.length && !error && <p className="talk-empty">No communities have been set up yet.</p>}
      </section> : <section className="talk-feed">
        {list.topics.map(topic => <article className={`talk-card talk-feed-card ${topic.pinned ? 'is-pinned' : ''}`} key={topic.id} onClick={event => { if (!(event.target as HTMLElement).closest('button, a, input, select, summary')) openTopic(topic.id); }}>
          <PostMenu label={topic.title} items={stateItems(topic)}/>
          {repostLine(topic)}
          <div className="talk-meta"><CommunityIcon id={topic.category_id} size={22}/><button onClick={() => go({ category: topic.category_id })}><strong>c/{topic.category_id}</strong></button><span>·</span><time dateTime={topic.created_at} title={date(topic.created_at)}>{ago(topic.created_at)}</time><span>·</span><AuthorIdentity author={topic.author} compact/></div>
          <h3><Link className="talk-card-title" to={`/forum?topic=${encodeURIComponent(topic.id)}`}>{topic.title}</Link></h3>
          <div className="talk-flairs">{flairs(topic)}{forumReadStatus(topic.last_activity_at, topic.states?.[0]?.read_at) && <span className="talk-flair is-unread">{forumReadStatus(topic.last_activity_at, topic.states?.[0]?.read_at)}</span>}</div>{contextLinks(topic)}
          {preview(topic.body) && <FeedSnippet text={preview(topic.body)}/>}
          {topic.poll && <PollCard poll={topic.poll} busy={busy} canVote={canPost && !topic.locked} onVote={option_ids => void votePoll(`/forum/topics/${encodeURIComponent(topic.id)}/poll/vote`, option_ids)}/>}
          <FeedPhotos topic={topic}/>
          <div className="talk-actions">
            {likeButton(topic, topic.id, false, topic.title)}
            <Link className="talk-pill" aria-label={`${topic._count?.replies || 0} comments on ${topic.title}`} to={`/forum?topic=${encodeURIComponent(topic.id)}`}><MessageCircle size={16}/>{topic._count?.replies || 0}</Link>
            {sendButton(() => share(topic), topic.title)}
            <span className="talk-active">active {ago(topic.last_activity_at)}</span>
          </div>
        </article>)}
        {!list.topics.length && !error && (hidePinned && list.pinnedCount > 0 && !list.total
          ? <p className="talk-empty">All matching posts are pinned. Select “Show pinned posts” to see them.</p>
          : <div className="talk-empty"><h3>{query ? 'No matches found' : view === 'unanswered' ? 'No unanswered topics' : view === 'solved' ? 'Solved questions will collect here' : 'Nothing here yet'}</h3><p>{query ? 'Try searching with a different word.' : view === 'saved' ? 'Save topics to build your reading list.' : view === 'following' ? 'Follow topics to get notified about new comments.' : 'Ask a question, share what you are building or post something you learned.'}</p><div className="talk-empty-actions">{!!activeFilters.length && <button className="talk-btn is-ghost" onClick={() => go(forumListParams(params, { q: undefined, category: undefined, quest: undefined, mission: undefined }))}>Clear filters</button>}{canCreate && <button className="talk-btn is-primary" onClick={startTopic}>Start a discussion</button>}</div></div>)}
      </section>}

      {!loading && pagination}
    </main>

    <aside className="talk-side">
      {viewer && <section className="talk-card forum-viewer"><h2 className="talk-side-title">Your portal identity</h2><AuthorIdentity author={viewer.author}/><button className="talk-btn is-ghost" disabled={busy} onClick={() => { setPreferences(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit badges & signature</button></section>}
      {context && <section className="talk-card"><h2 className="talk-side-title">{context.personal_progress ? 'Your portal context' : 'Portal catalogue'}</h2>{context.quests.slice(0, 3).map(q => <p className="forum-context-item" key={q.id}><Link to="/quests">{q.title}</Link>{context.personal_progress && <small>{q.completed ? 'Completed' : `${q.current || 0}/${q.criteria_value || 1}`}</small>}</p>)}{context.missions.slice(0, 3).map(m => <p className="forum-context-item" key={m.id}><Link to={`/missions/${m.id}`}>{m.title}</Link></p>)}{!context.quests.length && !context.missions.length && <p className="talk-hint">No linked quests or missions yet.</p>}</section>}
      {community ? <section className="talk-card talk-about">
        <div className="talk-about-banner" style={{ background: (communityStyle[community.id] || { color: '#14141c' }).color }}/>
        <h2>{community.name}</h2>
        <p className="talk-snippet">{community.description}</p>
        <dl className="talk-stats"><div><dt>Topics</dt><dd>{community._count?.topics || 0}</dd></div><div><dt>Posting</dt><dd>{community.staff_only ? 'Staff' : 'Everyone'}</dd></div></dl>
        {canPost && (!community.staff_only || staff) && <button className="talk-btn is-primary is-block" disabled={busy || loading} onClick={startTopic}>Create post</button>}
      </section> : <section className="talk-card talk-about">
        <div className="talk-about-banner"/>
        <h2>Cube Community</h2>
        <p className="talk-snippet">Ask questions, share what you are building and help other Cubes along the way.</p>
        {statsStatus === 'ready' ? <dl className="talk-stats"><div><dt>Topics</dt><dd>{stats.topics}</dd></div><div><dt>Comments</dt><dd>{stats.replies}</dd></div><div><dt>Solved</dt><dd>{stats.solved}</dd></div></dl> : statsNotice}
      </section>}

      <section className="talk-card">
        <h2 className="talk-side-title">Most active · last 30 days</h2>
        {statsStatus !== 'ready' ? statsNotice : stats.contributors.length ? <ol className="talk-people">{stats.contributors.map(({ author, topics }) => <li key={author.id}><PortalAvatar author={author} size={28}/><AuthorIdentity author={author} compact/><small title={`${topics} ${topics === 1 ? 'post' : 'posts'} started in the last 30 days`}>{topics} {topics === 1 ? 'post' : 'posts'}</small></li>)}</ol> : <p className="talk-hint">No posts in the last 30 days.</p>}
      </section>

      <section className="talk-card">
        <h2 className="talk-side-title">Waiting for a reply</h2>
        {statsStatus !== 'ready' ? statsNotice : stats.unanswered.length ? <ul className="talk-side-topics">{stats.unanswered.map(topic => <li key={topic.id}><p className="talk-meta is-sub"><CommunityIcon id={topic.category_id} size={18}/>c/{topic.category_id} · {ago(topic.created_at)}</p><button disabled={busy} onClick={() => openTopic(topic.id)}>{topic.title}</button></li>)}</ul> : <p className="talk-hint">Every topic has a reply. 🎉</p>}
      </section>
    </aside>
    <footer className="talk-credits" aria-label="Forum contributors">
      <span>Built by</span>
      <a href="https://x.iceberg-digital.co.uk/x/018" target="_blank" rel="noopener noreferrer" aria-label="Cube #018 — opens in a new tab">Cube #018</a>
      <span aria-hidden="true">&amp;</span>
      <a href="https://x.iceberg-digital.co.uk/x/013" target="_blank" rel="noopener noreferrer" aria-label="Cube #013 — opens in a new tab">Cube #013</a>
    </footer>
  </div>;
}
