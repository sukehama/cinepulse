import { UserProfile, WatchHistoryEntry, FriendActivity, CommunityReview } from '../types';

export const CURRENT_USER: UserProfile = {
  id: 'user_default',
  name: 'Film Explorer',
  handle: '@explorer',
  email: '',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
  bannerUrl: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80',
  bio: 'Film enthusiast & TV series tracker on CinePulse.',
  themeGradient: {
    name: 'Obsidian Noir',
    from: '#000000',
    to: '#0a0a0c',
  },
  favoriteFourIds: [],
  customLists: [],
  stats: {
    totalFilms: 0,
    totalShows: 0,
    totalHours: 0,
    averageRating: 0,
  },
};

export const MOCK_FRIENDS: UserProfile[] = [];

export const INITIAL_WATCH_HISTORY: WatchHistoryEntry[] = [];

export const FRIEND_ACTIVITIES: FriendActivity[] = [];

export const SAMPLE_IMPORTS: Record<'stremio' | 'trakt' | 'letterboxd' | 'netflix', WatchHistoryEntry[]> = {
  stremio: [],
  trakt: [],
  letterboxd: [],
  netflix: [],
};

export const SEED_COMMUNITY_REVIEWS: CommunityReview[] = [
  {
    id: 'rev_dune_1',
    mediaId: 'dune-part-two',
    userId: 'critic_elena',
    authorName: 'Elena Vance',
    authorHandle: '@elenav',
    authorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    rating: 9.5,
    content: 'Monumental sci-fi filmmaking. The Giedi Prime infrared arena sequence alone earns its place among the great theatrical set pieces of the decade.',
    hasSpoilers: false,
    createdAt: '2025-02-14',
    likes: 42,
  },
  {
    id: 'rev_dune_2',
    mediaId: 'dune-part-two',
    userId: 'critic_marcus',
    authorName: 'Marcus Chen',
    authorHandle: '@mchen_film',
    authorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    rating: 9.0,
    content: 'The ending diverges sharply from Herbert by having Chani walk away into the desert right as Paul triggers the holy war against the Great Houses—making the tragedy cut twice as deep.',
    hasSpoilers: true,
    createdAt: '2025-02-18',
    likes: 27,
  },
  {
    id: 'rev_sev_1',
    mediaId: 'severance',
    userId: 'critic_nora',
    authorName: 'Nora Lindqvist',
    authorHandle: '@noral',
    authorAvatar: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=200&q=80',
    rating: 9.5,
    content: 'Every sterile white hallway feels like a Kubrick nightmare sharpened into corporate satire. Precision editing from frame one.',
    hasSpoilers: false,
    seasonNumber: 1,
    createdAt: '2025-01-22',
    likes: 38,
  },
  {
    id: 'rev_sev_2',
    mediaId: 'severance',
    userId: 'critic_devon',
    authorName: 'Devon Mercer',
    authorHandle: '@dmercer',
    authorAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
    rating: 10,
    content: 'That Season 1 finale reveal—Helly discovering she is Helena Eagan while Innie Mark screams "She is alive!" holding Gemma’s photo—is peak television tension.',
    hasSpoilers: true,
    seasonNumber: 1,
    createdAt: '2025-01-28',
    likes: 64,
  },
  {
    id: 'rev_bb_1',
    mediaId: 'breaking-bad',
    userId: 'critic_elena',
    authorName: 'Elena Vance',
    authorHandle: '@elenav',
    authorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    rating: 10,
    content: 'Five seasons of airtight cause-and-effect writing. Every character choice echoes forward until nothing is left standing.',
    hasSpoilers: false,
    createdAt: '2025-02-02',
    likes: 91,
  },
  {
    id: 'rev_opp_1',
    mediaId: 'oppenheimer',
    userId: 'critic_marcus',
    authorName: 'Marcus Chen',
    authorHandle: '@mchen_film',
    authorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    rating: 9.0,
    content: 'Nolan turns a three-hour security clearance hearing into a relentless psychological thriller driven by Ludwig Goransson’s score.',
    hasSpoilers: false,
    createdAt: '2025-01-11',
    likes: 53,
  },
];
