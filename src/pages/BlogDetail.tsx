import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Calendar,
  Share2,
  Sparkles,
  Lightbulb,
  Compass,
  Train,
  Check,
  ExternalLink,
  ChevronRight,
  BookOpen,
  Route,
  Zap,
  Shield,
  Layers,
  Award,
  Bookmark,
  Bot,
  MessageSquare,
  MapPin,
  Camera
} from 'lucide-react';
import { getBlogBySlug } from '../services/api';
import type { BlogArticle } from '../types';
import { FALLBACK_BLOGS } from '../data/fallbackBlogs';
import { isArticleSaved, toggleSaveArticle, getOfflineCachedArticle } from '../utils/bookmarkUtils';
import AudioStoryPlayer from '../components/AudioStoryPlayer';
import ArticleCommunityTips from '../components/ArticleCommunityTips';

interface StoryChapter {
  id: string;
  chapterNumber: number;
  title: string;
  paragraphs: string[];
  image?: {
    url: string;
    caption?: string;
    altText?: string;
  };
  callout?: {
    type: 'tip' | 'trivia' | 'quote';
    title?: string;
    content: string;
  };
}

// Helper to parse **bold** text and *italic* text and strip asterisks into styled strong/em elements
function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+?\*\*|\*[^*]+?\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      const inner = part.slice(2, -2).trim();
      return (
        <strong key={idx} className="font-bold text-white tracking-wide">
          {inner}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      const inner = part.slice(1, -1).trim();
      return (
        <em key={idx} className="italic text-slate-200">
          {inner}
        </em>
      );
    }
    // Clean any stray dangling double asterisks from unclosed or boundary markdown
    const cleaned = part.replace(/\*\*/g, '');
    return <span key={idx}>{cleaned}</span>;
  });
}

// Helper to render paragraphs with clean bold text, bullet points, and proper spacing
function renderFormattedParagraph(paragraph: string) {
  const lines = paragraph.split('\n');
  return (
    <div className="space-y-2.5">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) return null;

        // Subheadings like **1. Nearest Railway Station & Key Trains**: or 1. Nearest Railway Station & Key Trains:
        const cleanForCheck = trimmed.replace(/\*\*/g, '').trim();
        const isSubheading =
          (/^\d+\.\s+[A-Za-z]/.test(cleanForCheck) && cleanForCheck.length < 90) ||
          /^\*\*.+\*\*[:]?$/.test(trimmed);

        if (isSubheading) {
          const cleanSubheading = cleanForCheck.replace(/:$/, '').trim();
          return (
            <h4 key={lineIdx} className="text-sm sm:text-base font-bold text-emerald-400 pt-3 pb-1 tracking-tight flex items-center gap-2">
              <span className="w-1.5 h-3.5 bg-emerald-400 rounded-full inline-block shrink-0 shadow-sm shadow-emerald-400/50" />
              <span>{cleanSubheading}</span>
            </h4>
          );
        }

        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ');
        const cleanLine = isBullet ? trimmed.replace(/^[-•*]\s+/, '') : trimmed;

        if (isBullet) {
          return (
            <div key={lineIdx} className="flex items-start gap-2.5 pl-2 my-1 text-slate-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-2 shrink-0 shadow-sm shadow-emerald-400/60" />
              <div className="flex-1 leading-relaxed text-sm sm:text-base">
                {renderFormattedText(cleanLine)}
              </div>
            </div>
          );
        }

        return (
          <p key={lineIdx} className="leading-relaxed text-sm sm:text-base text-slate-300">
            {renderFormattedText(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

export default function BlogDetail() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [article, setArticle] = useState<BlogArticle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState<boolean>(false);

  // Animated Scroll Tracking
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [activeChapterIndex, setActiveChapterIndex] = useState<number>(0);
  const [settledChapters, setSettledChapters] = useState<Set<string>>(new Set());
  const settledChaptersRef = useRef<Set<string>>(new Set());
  const storyContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      let isMounted = true;
      const fetchArticle = async () => {
        if (!slug) return;
        const cleanSlug = slug.trim().toLowerCase();

        // Instant local render from offline cache or bundled articles so email deep-links never hang on cold-start
        const cached = getOfflineCachedArticle(slug);
        if (cached && isMounted) {
          setArticle(cached);
          setIsSaved(true);
          setLoading(false);
        } else {
          const localMatch = FALLBACK_BLOGS.find(
            a => a.slug.toLowerCase() === cleanSlug || a.id.toLowerCase() === cleanSlug
          );
          if (localMatch && isMounted) {
            setArticle(localMatch);
            setIsSaved(isArticleSaved(localMatch.slug));
            setLoading(false);
          } else {
            setLoading(true);
          }
        }

        try {
          const res = await getBlogBySlug(slug);
          if (isMounted && res?.data) {
            setArticle(res.data);
            setIsSaved(isArticleSaved(res.data.slug));
            setLoading(false);
            return;
          }
        } catch (err) {
          console.warn('Backend unavailable, using offline cache / fallback:', err);
        }

        if (isMounted) {
          const fallbackMatch = FALLBACK_BLOGS.find(
            a => a.slug.toLowerCase() === cleanSlug || a.id.toLowerCase() === cleanSlug
          );
          if (fallbackMatch || cached) {
            const art = cached || fallbackMatch!;
            setArticle(art);
            setIsSaved(isArticleSaved(art.slug));
          } else {
            setArticle(FALLBACK_BLOGS[0]);
            setIsSaved(isArticleSaved(FALLBACK_BLOGS[0].slug));
          }
          setLoading(false);
        }
      };

      fetchArticle();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return () => { isMounted = false; };
    }, [slug]);

  // Group linear sections into rich Chapters for alternating Zig-Zag layout
  const chapters = useMemo<StoryChapter[]>(() => {
    if (!article || !article.sections) return [];

    const result: StoryChapter[] = [];
    let current: StoryChapter | null = null;
    let chCount = 0;

    for (const sec of article.sections) {
      if (sec.type === 'heading') {
        if (current) result.push(current);
        chCount++;
        current = {
          id: `story-chapter-${chCount}`,
          chapterNumber: chCount,
          title: sec.title || `Chapter ${chCount}`,
          paragraphs: sec.content ? sec.content.split('\n\n').map(s => s.trim()).filter(Boolean) : [],
          image: undefined,
          callout: undefined
        };
      } else if (sec.type === 'paragraph') {
        if (!current) {
          chCount++;
          current = {
            id: `story-chapter-${chCount}`,
            chapterNumber: chCount,
            title: `Introduction`,
            paragraphs: [],
            image: undefined,
            callout: undefined
          };
        }
        if (sec.content) {
          const splitParagraphs = sec.content.split('\n\n').map(s => s.trim()).filter(Boolean);
          current.paragraphs.push(...splitParagraphs);
        }
      } else if (sec.type === 'image') {
        if (current && !current.image) {
          current.image = {
            url: sec.imageUrl || '',
            caption: sec.imageCaption,
            altText: sec.altText
          };
        } else if (current) {
          // If chapter already has an image, push current and start fresh chapter
          result.push(current);
          chCount++;
          current = {
            id: `story-chapter-${chCount}`,
            chapterNumber: chCount,
            title: sec.title || `Visual Chapter ${chCount}`,
            paragraphs: [],
            image: {
              url: sec.imageUrl || '',
              caption: sec.imageCaption,
              altText: sec.altText
            },
            callout: undefined
          };
        } else {
          chCount++;
          current = {
            id: `story-chapter-${chCount}`,
            chapterNumber: chCount,
            title: `Visual Chronicle`,
            paragraphs: [],
            image: {
              url: sec.imageUrl || '',
              caption: sec.imageCaption,
              altText: sec.altText
            },
            callout: undefined
          };
        }
      } else if (sec.type === 'tip' || sec.type === 'trivia' || sec.type === 'quote') {
        if (current) {
          current.callout = {
            type: sec.type,
            title: sec.title,
            content: sec.content || ''
          };
        }
      }
    }

    if (current) result.push(current);
    return result;
  }, [article]);

  // Chapters that contain milestone landmark images
  const chaptersWithImages = useMemo(() => {
    return chapters.filter(c => !!c.image?.url);
  }, [chapters]);

  // Scroll Progress and Active Milestone Tracking (Zero-Lag Hardware Accelerated)
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const windowHeight = window.innerHeight;

          // Determine which milestone is currently in focus and which have docked
          let newActiveIdx = 0;
          const newSettled = new Set<string>();

          chapters.forEach((ch, idx) => {
            const el = document.getElementById(ch.id);
            if (el) {
              const r = el.getBoundingClientRect();
              if (r.top <= windowHeight * 0.45) {
                newActiveIdx = idx;
              }
              // Milestone approaches view: landmark glides down from deck and settles
              if (r.top <= windowHeight * 0.85) {
                newSettled.add(ch.id);
              }
            }
          });
          setActiveChapterIndex(newActiveIdx);

          // Zero-lag threshold check: only trigger state update if settled set changed
          const prev = settledChaptersRef.current;
          let hasChanged = prev.size !== newSettled.size;
          if (!hasChanged) {
            for (const id of newSettled) {
              if (!prev.has(id)) {
                hasChanged = true;
                break;
              }
            }
          }
          if (hasChanged) {
            settledChaptersRef.current = newSettled;
            setSettledChapters(new Set(newSettled));
          }

          // Top global progress bar ratio
          const container = storyContainerRef.current;
          if (container) {
            const rect = container.getBoundingClientRect();
            const totalDistance = rect.height - windowHeight * 0.5;
            if (totalDistance > 0) {
              const traveled = (windowHeight * 0.45) - rect.top;
              const ratio = Math.max(0, Math.min(1, traveled / totalDistance));
              setScrollProgress(ratio);
            }
          }

          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [chapters]);

  const scrollToChapter = (chapterId: string) => {
    const el = document.getElementById(chapterId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleToggleSave = () => {
    if (!article) return;
    const saved = toggleSaveArticle(article);
    setIsSaved(saved);
  };

  const handleAskRailAi = (prompt: string) => {
    const primaryTrain = article?.relatedTrains?.[0]?.trainNumber || '';
    const destName = article?.title.split(':')[0].trim();
    window.dispatchEvent(new CustomEvent('rail-ai:open', {
      detail: {
        prompt,
        trainNumber: primaryTrain,
        context: {
          destination: destName,
          title: article?.title,
          relatedTrains: article?.relatedTrains,
          quickFacts: article?.quickFacts
        }
      }
    }));
  };

  const getAiPrompts = (art: BlogArticle): string[] => {
    const destName = art.title.split(':')[0].trim();
    const primaryTrain = art.relatedTrains?.[0];
    const railheadFact = art.quickFacts?.find(f => f.label.toLowerCase().includes('railhead'));
    const railhead = railheadFact?.value || 'nearest railhead';

    switch (art.slug) {
      case 'shimla-queen-of-hills':
      case 'kalka-shimla-unesco-toy-train':
        return [
          'Which trains run from Kalka to Shimla on the UNESCO toy train line?',
          'What are the timings and booking rules for the Himalayan Queen and Vistadome?',
          'How to reach Shimla by train from Delhi and Chandigarh?'
        ];
      case 'konkan-railway-scenic-odyssey':
        return [
          'What is the best month to see Dudhsagar Falls by train on Konkan Railway?',
          'Which side has Arabian Sea views on Mandovi Express from Mumbai to Goa?',
          'Why does Indian Railways operate a special Monsoon Timetable on Konkan Railway?'
        ];
      case 'vande-bharat-evolution-future-sleeper':
        return [
          'How does the Kavach anti-collision system work on Vande Bharat?',
          'When will Vande Bharat Sleeper trains launch for overnight routes?',
          'What is the top speed and acceleration of Vande Bharat 2.0?'
        ];
      case 'pamban-sea-bridge-rameswaram':
        return [
          'Is the new Pamban vertical lift sea bridge operational for passenger trains?',
          'Which trains run from Chennai to Rameswaram over the sea?',
          'Why do trains run at 10-15 km/h across the Pamban rail bridge?'
        ];
      case 'csmt-mumbai-unesco-gothic-wonder':
        return [
          'What are the most famous heritage trains departing from CSMT Mumbai?',
          'Why is CSMT designated as a UNESCO World Heritage site?',
          'How many platforms are there at CSMT Mumbai?'
        ];
      case 'nilgiri-mountain-railway-rack-pinion':
        return [
          'Why does the steam engine push the train from behind on Nilgiri Mountain Railway?',
          'How far in advance do Ooty toy train tickets open on IRCTC?',
          'What is the route between Mettupalayam and Ooty?'
        ];
      case 'mastering-irctc-tatkal-booking-rules':
        return [
          'What are the exact Tatkal opening hours for AC and Sleeper tickets?',
          'When is the 1st and final reservation chart prepared for trains departing after 2 PM?',
          'How to pre-save passenger details in IRCTC Master List before 10 AM?'
        ];
      case 'iconic-station-food-indian-railways':
        return [
          'How to order food directly to my train seat using IRCTC e-Catering?',
          'What are the most famous station snacks in Madhya Pradesh and South India?',
          'Which stations are known for authentic Kulhad Chai?'
        ];
      default:
        return [
          primaryTrain
            ? `Which trains connect to ${destName} via ${primaryTrain.trainName} (${primaryTrain.trainNumber})?`
            : `Which trains connect to ${destName} via ${railhead}?`,
          `How to plan a train journey to ${destName} from Delhi and major cities?`,
          `What are the best mountain travel tips and railhead routes for ${destName}?`
        ];
    }
  };

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share && article) {
      navigator.share({
        title: article.title,
        text: article.subtitle,
        url: url
      }).catch(() => { });
    } else {
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const getQuickFactIcon = (iconName?: string) => {
    switch (iconName) {
      case 'route': return <Route className="w-4 h-4 text-emerald-400" />;
      case 'zap': return <Zap className="w-4 h-4 text-amber-400" />;
      case 'shield': return <Shield className="w-4 h-4 text-blue-400" />;
      case 'layers': return <Layers className="w-4 h-4 text-purple-400" />;
      case 'award': return <Award className="w-4 h-4 text-amber-400" />;
      case 'clock': return <Clock className="w-4 h-4 text-indigo-400" />;
      default: return <Compass className="w-4 h-4 text-emerald-400" />;
    }
  };

  if (loading && !article) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-400">Loading Railway Story...</p>
        </div>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 text-center">
        <h2 className="text-xl font-bold text-white mb-2">Story Not Found</h2>
        <p className="text-xs text-slate-400 mb-4 max-w-sm">The article you are looking for may have been moved or archived.</p>
        <button
          onClick={() => navigate('/blogs')}
          className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 transition-colors"
        >
          Back to Rail Stories
        </button>
      </div>
    );
  }

  const moreArticles = FALLBACK_BLOGS.filter(a => a.id !== article.id).slice(0, 3);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24 pt-3 sm:pt-4 px-1.5 sm:px-6 lg:px-8 selection:bg-emerald-500/30">

      {/* Mobile Top Sticky Railway Progress Track */}
      <div className="lg:hidden sticky top-14 z-30 -mx-1.5 px-3 py-2 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 flex items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-2 overflow-hidden">
          <Train className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-bold text-slate-200 truncate">
            {chapters[activeChapterIndex]?.title || article.title}
          </span>
        </div>
        <span className="text-[11px] font-mono font-bold text-emerald-400 shrink-0">
          Ch {activeChapterIndex + 1}/{chapters.length}
        </span>
        <div className="absolute bottom-0 left-0 h-[2.5px] bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400 transition-all duration-150" style={{ width: `${Math.round(scrollProgress * 100)}%` }} />
      </div>

      <article className="w-full lg:max-w-[1440px] mx-auto space-y-10">

        {/* Top Navigation Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <button
              onClick={() => navigate('/blogs')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Stories</span>
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
            <span className="text-slate-500">{article.category}</span>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              onClick={handleToggleSave}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${isSaved
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white'
                }`}
              title={isSaved ? 'Remove from Saved' : 'Save for Offline Journey'}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span>{isSaved ? 'Saved for Journey' : 'Save Story'}</span>
            </button>

            <button
              onClick={handleShare}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-emerald-500/40 text-xs font-semibold text-slate-200 transition-all cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Link Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Article Header */}
        <header className="space-y-4 max-w-4xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-md text-xs font-bold tracking-wider uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              {article.category}
            </span>
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-500" /> {article.readTimeMinutes} min read
            </span>
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-500" /> {article.publishedDate}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black text-white leading-tight tracking-tight">
            {article.title}
          </h1>

          <p className="text-base sm:text-lg text-slate-300 leading-relaxed font-normal">
            {article.subtitle}
          </p>

          {/* Author Badge */}
          <div className="flex items-center gap-3 pt-2">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold text-sm shadow-inner">
              {article.author.charAt(0)}
            </div>
            <div>
              <p className="text-sm font-bold text-white">{article.author}</p>
              <p className="text-xs text-slate-400">{article.authorRole}</p>
            </div>
          </div>
        </header>

        {/* Crystal-Clear Enhanced Main Cover Image */}
        <div className="relative w-full rounded-3xl overflow-hidden border border-slate-800 shadow-2xl bg-slate-900 aspect-[16/9] max-h-[580px] group">
          <img
            src={article.coverImage}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-40 scale-105 pointer-events-none"
          />
          <img
            src={article.coverImage}
            alt={article.title}
            referrerPolicy="no-referrer"
            className="relative w-full h-full object-contain md:object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/images/blogs/vande-bharat-evolution-future-sleeper-1.jpg';
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent pointer-events-none" />

          <div className="absolute bottom-4 left-4 sm:bottom-6 sm:left-6 z-20 flex items-center gap-2 bg-slate-950/85 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-slate-700/60 text-xs text-slate-200">
            <Camera className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-medium">4K Ultra HD Verified Heritage Photograph</span>
          </div>
        </div>

        {/* Audio Narration Player */}
        <AudioStoryPlayer article={article} />

        {/* Quick Facts Strip */}
        {article.quickFacts && article.quickFacts.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 sm:p-5 rounded-2xl border border-slate-800 bg-slate-900/60 backdrop-blur-md shadow-xl">
            {article.quickFacts.map((fact, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                  {getQuickFactIcon(fact.icon)}
                  <span>{fact.label}</span>
                </div>
                <p className="text-sm sm:text-base font-bold text-white tracking-tight">
                  {fact.value}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* ========================================================================= */}
        {/* HERITAGE PHOTOGRAPHIC FLIGHT DECK (Option B: 3D Flying Deck)              */}
        {/* ========================================================================= */}
        {chaptersWithImages.length > 0 && (
          <div className="relative rounded-2xl sm:rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900/95 via-slate-950 to-slate-900/80 p-4 sm:p-6 backdrop-blur-xl shadow-2xl overflow-hidden">
            {/* Ambient background glow accents */}
            <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 -mb-8 -ml-8 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-800/70">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0">
                  <Camera className="w-5 h-5 text-emerald-400 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-black text-white tracking-tight">
                      Himalayan Landmark Flight Deck
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wider">
                      Live Deck
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Photographs rest in the deck and fly down to dock into their story milestone cards as you scroll.
                  </p>
                </div>
              </div>

              {/* Live Docking Status Counter */}
              <div className="flex items-center gap-2 self-start sm:self-center bg-slate-950/90 border border-slate-800 px-3.5 py-1.5 rounded-xl text-xs font-mono shrink-0 shadow-inner">
                <span className="text-slate-400">Docked:</span>
                <span className="font-bold text-emerald-400">
                  {chaptersWithImages.filter(ch => settledChapters.has(ch.id)).length} / {chaptersWithImages.length}
                </span>
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping ml-1" />
              </div>
            </div>

            {/* Deck Cards Carousel / Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {chaptersWithImages.map((ch) => {
                const isSettled = settledChapters.has(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => scrollToChapter(ch.id)}
                    className={`group relative rounded-xl border p-2 text-left transition-all duration-500 cursor-pointer overflow-hidden ${
                      isSettled
                        ? 'bg-slate-950/70 border-emerald-500/40 opacity-75 hover:opacity-100 hover:border-emerald-500/80'
                        : 'bg-slate-900/90 border-slate-700/80 shadow-lg shadow-emerald-950/30 hover:border-emerald-400/80 hover:-translate-y-1 hover:shadow-xl'
                    }`}
                  >
                    {/* Thumbnail Frame */}
                    <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-950 mb-2 border border-slate-800">
                      <img
                        src={ch.image!.url}
                        alt=""
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      {/* Milestone badge */}
                      <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/85 backdrop-blur-md border border-slate-700 text-[9px] font-mono font-bold text-slate-300">
                        M-0{ch.chapterNumber}
                      </div>

                      {/* In Deck vs Docked Badge */}
                      {isSettled ? (
                        <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/60 text-[9px] font-mono font-bold text-emerald-300 flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400" />
                          <span>Docked ↓</span>
                        </div>
                      ) : (
                        <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/90 border border-cyan-500/50 text-[9px] font-mono font-bold text-cyan-300 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                          <span>In Deck</span>
                        </div>
                      )}
                    </div>

                    {/* Milestone Title */}
                    <p className="text-[11px] font-bold text-white truncate group-hover:text-emerald-300 transition-colors">
                      {ch.title.replace(/^\d+\.\s*/, '')}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate mt-0.5">
                      {isSettled ? 'Settled in milestone card' : 'Click to launch milestone'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* EDITORIAL STORY CHAPTERS & MILESTONE QUICK NAVIGATION                     */}
        {/* ========================================================================= */}

        {/* Sticky Milestone Quick Navigation Bar */}
        {chapters.length > 0 && (
          <div className="sticky top-16 z-20 py-3 bg-slate-950/85 backdrop-blur-xl border-y border-slate-800/80 shadow-xl mb-8 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8">
            <div className="max-w-6xl lg:max-w-[1440px] mx-auto flex items-center gap-2 overflow-x-auto scrollbar-none py-1">
              <span className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider shrink-0 pr-1 flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-emerald-400 animate-spin-slow" />
                <span className="hidden sm:inline">Milestones:</span>
              </span>
              {chapters.map((ch, idx) => {
                const isActive = activeChapterIndex === idx;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => scrollToChapter(ch.id)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer shrink-0 ${isActive
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300 ring-2 ring-emerald-500/25 shadow-lg shadow-emerald-950/50 -translate-y-0.5'
                        : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                  >
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${isActive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}>
                      {idx + 1}
                    </span>
                    <span className="truncate max-w-[120px] sm:max-w-[170px]">
                      {ch.title.replace(/^\d+\.\s*/, '')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Story Chapters List */}
        <div ref={storyContainerRef} className="space-y-12 sm:space-y-16">
          {chapters.map((ch, idx) => {
            const isActive = activeChapterIndex === idx;

            return (
              <section
                key={ch.id}
                id={ch.id}
                className={`scroll-mt-28 p-5 sm:p-8 md:p-10 rounded-2xl sm:rounded-3xl border transition-all duration-300 backdrop-blur-md shadow-2xl ${isActive
                    ? 'border-emerald-500/50 bg-gradient-to-br from-slate-900 via-slate-900/90 to-slate-950 shadow-emerald-950/20 ring-1 ring-emerald-500/30'
                    : 'border-slate-800/80 bg-gradient-to-br from-slate-900/80 via-slate-950/70 to-slate-900/40 hover:border-slate-700/80'
                  }`}
              >
                {/* Chapter Header Badge */}
                <div className="flex items-center justify-between gap-3 mb-4 sm:mb-6">
                  <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono font-bold shadow-sm">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>MILESTONE {String(idx + 1).padStart(2, '0')}</span>
                  </div>
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-slate-800 to-transparent" />
                  <span className="text-xs font-mono font-bold text-slate-500">
                    0{idx + 1} / 0{chapters.length}
                  </span>
                </div>

                {/* Chapter Title */}
                <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-white leading-tight tracking-tight mb-6">
                  {ch.title}
                </h2>

                {/* Full-Width Showcase Landmark Photograph with Option B Flight Transition */}
                {ch.image && (() => {
                  const isSettled = settledChapters.has(ch.id);

                  return (
                    <div className="space-y-2.5 mb-8 w-full">
                      <div
                        className={`group relative rounded-2xl sm:rounded-3xl overflow-hidden border bg-slate-950 shadow-2xl aspect-[16/9] w-full max-h-[580px] transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
                          isSettled
                            ? 'translate-y-0 scale-100 opacity-100 border-slate-700/80 shadow-emerald-950/30'
                            : '-translate-y-8 scale-[0.97] opacity-40 border-slate-800/40 blur-[1px]'
                        }`}
                      >
                        {/* Ambient background glow from the photograph */}
                        <img
                          src={ch.image.url}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-40 scale-105 pointer-events-none"
                        />
                        {/* Master Photograph: object-contain ensures 100% of the scene is fully visible with ZERO cropping */}
                        <img
                          src={ch.image.url}
                          alt={ch.image.altText || ch.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="relative w-full h-full object-contain transition-transform duration-700 ease-out group-hover:scale-[1.01]"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/images/blogs/vande-bharat-evolution-future-sleeper-2.jpg';
                          }}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/40 via-transparent to-transparent pointer-events-none" />
                      </div>
                      {ch.image.caption && (
                        <p className="text-center text-xs sm:text-sm text-slate-400 italic px-2">
                          📸 {ch.image.caption}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Chapter Information */}
                <div className="space-y-4 text-slate-300 text-sm sm:text-base leading-relaxed font-normal">
                  {ch.paragraphs.map((p, pIdx) => (
                    <div key={pIdx}>
                      {renderFormattedParagraph(p)}
                    </div>
                  ))}
                </div>

                {/* Callout Box if present */}
                {ch.callout && (
                  <div className={`mt-6 p-4 sm:p-5 rounded-2xl border text-xs sm:text-sm leading-relaxed ${ch.callout.type === 'tip'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                      : ch.callout.type === 'trivia'
                        ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-100'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100 italic'
                    }`}>
                    <div className="flex items-center gap-1.5 font-bold mb-1.5 uppercase tracking-wider text-xs">
                      {ch.callout.type === 'tip' ? (
                        <>
                          <Lightbulb className="w-4 h-4 text-amber-400" />
                          <span className="text-amber-400">{ch.callout.title || 'Pro Traveler Tip'}</span>
                        </>
                      ) : ch.callout.type === 'trivia' ? (
                        <>
                          <Sparkles className="w-4 h-4 text-indigo-400" />
                          <span className="text-indigo-400">{ch.callout.title || 'Did You Know?'}</span>
                        </>
                      ) : (
                        <>
                          <Compass className="w-4 h-4 text-emerald-400" />
                          <span className="text-emerald-400">{ch.callout.title || 'Heritage Lore'}</span>
                        </>
                      )}
                    </div>
                    <div>{renderFormattedParagraph(ch.callout.content)}</div>
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* Featured Trains in this Article (Interactive Deep Linking) */}
        {article.relatedTrains && article.relatedTrains.length > 0 && (
          <div className="p-6 rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 space-y-4 shadow-xl">
            <div className="flex items-center gap-2">
              <Train className="w-5 h-5 text-emerald-400" />
              <h3 className="text-lg font-bold text-white">Trains Featured in this Story</h3>
            </div>
            <p className="text-xs text-slate-400">
              Track live positions, timetables, and ticket fare calculations directly in the app:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {article.relatedTrains.map((tr, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/90 hover:border-emerald-500/40 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-mono">
                      {tr.trainNumber}
                    </span>
                    <h4 className="text-xs font-bold text-white line-clamp-1">{tr.trainName}</h4>
                    <p className="text-[11px] text-slate-400 line-clamp-1">{tr.route}</p>
                  </div>

                  <button
                    onClick={() => navigate(`/trains/${tr.trainNumber}`)}
                    className="mt-3 w-full py-1.5 px-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Track Train</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tags Bar */}
        <div className="pt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 font-medium">Topic Tags:</span>
          {article.tags.map((tag, i) => (
            <span
              key={i}
              className="text-xs bg-slate-900 text-slate-300 px-3 py-1 rounded-lg border border-slate-800 hover:border-slate-700 transition-colors"
            >
              #{tag}
            </span>
          ))}
        </div>

        {/* Interactive Ask RailAI Section */}
        <div className="p-6 rounded-3xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-950 space-y-4 shadow-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>Ask RailAI About This Journey</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-medium">Gemini 2.5 Flash</span>
                </h3>
                <p className="text-xs text-slate-400">Tap any question below to get instant AI travel insights:</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {getAiPrompts(article).map((prompt, i) => (
              <button
                key={i}
                onClick={() => handleAskRailAi(prompt)}
                className="text-left p-3 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/50 hover:bg-indigo-950/20 text-xs text-slate-300 hover:text-white transition-all cursor-pointer flex items-start gap-2 group"
              >
                <MessageSquare className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                <span className="line-clamp-2 leading-relaxed">{prompt}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Passenger Travel Tips & Community Section */}
        <ArticleCommunityTips slug={article.slug} />

        {/* Read More Stories Section */}
        <section className="pt-10 border-t border-slate-800/80 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-emerald-400" />
              <span>More Rail Stories</span>
            </h3>
            <button
              onClick={() => navigate('/blogs')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
            >
              View All Stories →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {moreArticles.map((item) => (
              <div
                key={item.id}
                onClick={() => navigate(`/blogs/${item.slug}`)}
                className="group p-3 rounded-2xl border border-slate-800 bg-slate-900/60 hover:bg-slate-900 hover:border-slate-700 transition-all cursor-pointer space-y-2.5"
              >
                <div className="h-32 rounded-xl overflow-hidden bg-slate-800 relative">
                  <img
                    src={item.coverImage}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/images/blogs/vande-bharat-evolution-future-sleeper-1.jpg';
                    }}
                  />
                  <span className="absolute top-2 left-2 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-950/80 text-emerald-400 backdrop-blur-md">
                    {item.category}
                  </span>
                </div>
                <h4 className="text-xs font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                  {item.title}
                </h4>
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-500" /> {item.readTimeMinutes} min read
                </p>
              </div>
            ))}
          </div>
        </section>

      </article>
    </div>
  );
}
