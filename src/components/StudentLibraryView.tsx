import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Image,
  ActivityIndicator,
} from 'react-native';
import {
  BookOpen,
  Search,
  X,
  MapPin,
  Barcode,
  CheckCircle2,
  AlertCircle,
  Building2,
  Layers,
  User,
  GraduationCap,
  Monitor,
  FlaskConical,
  ScanBarcode,
  BookMarked,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
} from 'lucide-react-native';
import api from '../config/api';

export interface BookCopyDetail {
  copy_number?: number;
  serial_no?: string;
  accession?: string;
  barcode?: string;
  status?: string;
}

export interface BookItem {
  _id?: string;
  id?: string;
  title: string;
  author: string;
  category?: string;
  category_code?: string;
  shelf?: string;
  total?: number;
  available?: number;
  available_copies?: number;
  publisher?: string;
  edition?: string;
  accession?: string;
  barcode?: string;
  isbn?: string;
  copies_detail?: BookCopyDetail[];
  status?: string;
  issuedAt?: string | null;
  dueDate?: string | null;
  returnedAt?: string | null;
  fine?: number;
}

interface LibraryCategoryItem {
  name: string;
  count?: number;
}

interface LibraryInfo {
  id?: string;
  name?: string;
  code?: string;
}

interface StudentLibraryViewProps {
  data: any;
  onRefresh?: () => void;
}

const PRIMARY_CATEGORIES = [
  {
    id: 'General',
    label: 'General',
    icon: BookOpen,
    iconColor: '#0052CC',
    bgColor: '#EFF6FF',
    borderColor: '#DBEAFE',
  },
  {
    id: 'Diploma',
    label: 'Diploma',
    icon: GraduationCap,
    iconColor: '#16A34A',
    bgColor: '#F0FDF4',
  },
  {
    id: 'Computers',
    label: 'Computers',
    icon: Monitor,
    iconColor: '#D97706',
    bgColor: '#FFF7ED',
  },
  {
    id: 'Science',
    label: 'Science',
    icon: FlaskConical,
    iconColor: '#9333EA',
    bgColor: '#FAF5FF',
  },
];

const SORT_OPTIONS = [
  { value: 'title_asc', label: 'Title (A → Z)' },
  { value: 'title_desc', label: 'Title (Z → A)' },
  { value: 'author_asc', label: 'Author (A → Z)' },
  { value: 'available_desc', label: 'Highest Available' },
  { value: 'newest', label: 'Recently Added' },
];

const AVAILABILITY_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'available', label: 'In Stock' },
  { value: 'issued', label: 'Out of Stock' },
];

const SHOW_SUMMARY_METRICS = true;
const SHOW_CATEGORIES = true;

const renderHighlightedText = (
  text: string,
  query: string,
  highlightStyle: any
): React.ReactNode => {
  const trimmed = query.trim();
  if (!trimmed || !text) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  const lowerQuery = trimmed.toLowerCase();
  return parts.map((part, index) =>
    part.toLowerCase() === lowerQuery ? (
      <Text key={`hl_${index}`} style={highlightStyle}>
        {part}
      </Text>
    ) : (
      <React.Fragment key={`txt_${index}`}>{part}</React.Fragment>
    )
  );
};

const formatLibraryDate = (value?: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const normalizeBooksList = (source: any): BookItem[] => {
  if (!source) return [];
  if (Array.isArray(source)) return source;
  if (Array.isArray(source.books)) return source.books;
  if (source.data && Array.isArray(source.data.books)) return source.data.books;
  if (source.data && Array.isArray(source.data)) return source.data;
  return [];
};

export default function StudentLibraryView({ data }: StudentLibraryViewProps) {
  const [books, setBooks] = useState<BookItem[]>(() => normalizeBooksList(data));
  const [stats, setStats] = useState<any>(() => data?.stats || {});
  const [pagination, setPagination] = useState<any>(() => data?.pagination || {
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
  });
  const [assignedLibrary, setAssignedLibrary] = useState<LibraryInfo | null>(
    () => data?.library || data?.data?.library || null
  );
  const [hasMappedLibrary, setHasMappedLibrary] = useState<boolean>(
    () => data?.hasMappedLibrary !== false && data?.data?.hasMappedLibrary !== false
  );
  const [isConnected, setIsConnected] = useState<boolean>(() => data?.isConnected !== false);

  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedShelf, setSelectedShelf] = useState<string>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('title_asc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(false);

  const [selectedBook, setSelectedBook] = useState<BookItem | null>(null);
  const [showAllCategoriesModal, setShowAllCategoriesModal] = useState(false);
  const [showShelvesModal, setShowShelvesModal] = useState(false);
  const [showSortModal, setShowSortModal] = useState(false);

  const booksHistory: BookItem[] = useMemo(() => {
    if (Array.isArray(data?.history)) return data.history;
    if (Array.isArray(data?.data?.history)) return data.data.history;
    return [];
  }, [data]);

  const filteredBooks: BookItem[] = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return booksHistory.filter((book) => {
      if (
        selectedCategory !== 'all' &&
        !(book.category || '').toLowerCase().includes(selectedCategory.toLowerCase())
      ) {
        return false;
      }
      if (!query) return true;
      return [
        book.title,
        book.author,
        book.category,
        book.shelf,
        book.barcode,
        book.accession,
        book.isbn,
        book.status,
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [booksHistory, searchQuery, selectedCategory]);

  const searchSuggestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    const source = books.length > 0 ? books : booksHistory;
    const scored = source
      .map((book) => {
        const title = (book.title || '').toLowerCase();
        const author = (book.author || '').toLowerCase();
        const metadata = [book.category, book.barcode, book.accession, book.isbn]
          .some((value) => String(value || '').toLowerCase().includes(query));
        const score = title.startsWith(query)
          ? 4
          : title.includes(query)
            ? 3
            : author.includes(query)
              ? 2
              : metadata
                ? 1
                : 0;
        return { book, score };
      })
      .filter((item) => item.score > 0)
      .sort((left, right) => right.score - left.score);

    return scored.slice(0, 6).map((item) => item.book);
  }, [books, booksHistory, searchQuery]);

  const hasInteractedRef = useRef(false);
  const fetchCounterRef = useRef(0);

  // Sync initial or refreshed payload from StudentModuleDetailModal
  useEffect(() => {
    const initialBooks = normalizeBooksList(data);
    setBooks(initialBooks);
    setStats(data?.stats || {});
    setPagination(
      data?.pagination || {
        total: initialBooks.length,
        page: 1,
        limit: 12,
        totalPages: 1,
      }
    );
    setAssignedLibrary(data?.library || data?.data?.library || null);
    setHasMappedLibrary(
      data?.hasMappedLibrary !== false && data?.data?.hasMappedLibrary !== false
    );
    setIsConnected(data?.isConnected !== false);
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedShelf('all');
    setAvailabilityFilter('all');
    setSortBy('title_asc');
    setCurrentPage(data?.pagination?.page || 1);
    hasInteractedRef.current = false;
  }, [data]);

  const fetchCatalogBooks = useCallback(
    async (page = 1, overrides?: {
      search?: string;
      category?: string;
      shelf?: string;
      availability?: string;
      sort?: string;
    }) => {
      const requestId = ++fetchCounterRef.current;
      const activeSearch = overrides?.search ?? searchQuery;
      const activeCategory = overrides?.category ?? selectedCategory;
      const activeShelf = overrides?.shelf ?? selectedShelf;
      const activeAvailability = overrides?.availability ?? availabilityFilter;
      const activeSort = overrides?.sort ?? sortBy;

      setCatalogLoading(true);
      try {
        const res = await api.get('/library/books', {
          params: {
            page,
            limit: 12,
            search: activeSearch.trim(),
            category: activeCategory === 'all' ? '' : activeCategory,
            shelf: activeShelf === 'all' ? '' : activeShelf,
            availability: activeAvailability,
            sort: activeSort,
          },
        });

        if (requestId !== fetchCounterRef.current) return;
        if (res.data?.success) {
          const payload = res.data.data || {};
          setBooks(payload.books || []);
          setPagination(
            payload.pagination || {
              total: (payload.books || []).length,
              page,
              limit: 12,
              totalPages: 1,
            }
          );
          setCurrentPage(payload.pagination?.page || page);
          if (payload.stats) {
            setStats(payload.stats);
          }
          setAssignedLibrary(payload.library || res.data.library || null);
          setHasMappedLibrary(
            payload.hasMappedLibrary !== false && res.data.hasMappedLibrary !== false
          );
          setIsConnected(res.data.isConnected !== false);
        }
      } catch {
        // Keep current visible catalog on transient network error
      } finally {
        if (requestId === fetchCounterRef.current) {
          setCatalogLoading(false);
        }
      }
    },
    [searchQuery, selectedCategory, selectedShelf, availabilityFilter, sortBy]
  );

  // Debounced re-fetch when user searches or changes filters (matches web Library.jsx)
  useEffect(() => {
    if (!hasInteractedRef.current) return;
    const timer = setTimeout(() => {
      fetchCatalogBooks(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory, selectedShelf, availabilityFilter, sortBy, fetchCatalogBooks]);

  const categoriesList: LibraryCategoryItem[] = useMemo(() => {
    const rawCats: any[] = data?.categories || [];
    return rawCats
      .map((c) => {
        if (typeof c === 'string') return { name: c.trim() };
        if (c && typeof c.name === 'string') return { name: c.name.trim(), count: c.count };
        return null;
      })
      .filter((c): c is LibraryCategoryItem => Boolean(c && c.name));
  }, [data]);

  const shelvesList: string[] = useMemo(() => {
    const rawShelves: any[] = data?.shelves || [];
    return rawShelves.map((s) => String(s || '').trim()).filter(Boolean);
  }, [data]);

  const totalBooksCount = Number(
    stats?.totalCopies || stats?.totalTitles || pagination?.total || books.length || 0
  );
  const availableBooksCount = Number(stats?.availableCopies || 0);
  const issuedBooksCount = Math.max(0, totalBooksCount - availableBooksCount);

  const totalPages = Math.max(1, Number(pagination?.totalPages || 1));
  const totalMatchingBooks = Number(pagination?.total ?? books.length ?? 0);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCategory !== 'all' ||
    selectedShelf !== 'all' ||
    availabilityFilter !== 'all' ||
    sortBy !== 'title_asc';

  const resetFilters = () => {
    hasInteractedRef.current = true;
    setSearchQuery('');
    setShowSuggestions(false);
    setSelectedCategory('all');
    setSelectedShelf('all');
    setAvailabilityFilter('all');
    setSortBy('title_asc');
  };

  const handleCategoryPress = (catId: string) => {
    hasInteractedRef.current = true;
    setSelectedCategory((prev) =>
      prev.toLowerCase() === catId.toLowerCase() ? 'all' : catId
    );
  };

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || catalogLoading) return;
    hasInteractedRef.current = true;
    setCurrentPage(newPage);
    fetchCatalogBooks(newPage);
  };

  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label || 'Title (A → Z)';

  return (
    <View style={styles.container}>
      {/* Disconnection Notice */}
      {!isConnected && (
        <View style={styles.noticeCard}>
          <AlertCircle size={18} color="#D97706" style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.noticeTitle}>Library Connection In Progress</Text>
            <Text style={styles.noticeSub}>
              The campus library database is syncing. Displaying institutional catalog.
            </Text>
          </View>
        </View>
      )}

      {isConnected && !hasMappedLibrary ? (
        <View style={styles.unmappedNoticeCard}>
          <AlertCircle size={18} color="#1D4ED8" style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.unmappedNoticeTitle}>
              No Library Assigned to Your College
            </Text>
            <Text style={styles.unmappedNoticeSub}>
              Your college has not been mapped to a library yet. Please contact the library
              administrator.
            </Text>
          </View>
        </View>
      ) : null}

      {/* 1. HERO BANNER CARD (WITH ASSET WEBP BACKGROUND & INTEGRATED SEARCH BAR) */}
      <View style={styles.heroCard}>
        <Image
          source={require('../../assets/Library-Books.webp')}
          style={styles.heroBgImage}
          resizeMode="cover"
        />

        <View style={styles.heroCardContent}>
          {/* Top Text Content (Search & Explore + Subtitle) */}
          <View style={styles.heroTopRow}>
            <View style={styles.heroTextContainer}>
              {assignedLibrary?.name ? (
                <View style={styles.libraryBadgePill}>
                  <Text style={styles.libraryBadgeText} numberOfLines={1}>
                    {assignedLibrary.name}
                    {assignedLibrary.code ? ` (${assignedLibrary.code})` : ''}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.heroTitle}>Search & Explore</Text>
              <Text style={styles.heroSubtitle}>
                Books, Journals, E-Resources{'\n'}and More
              </Text>
            </View>
          </View>

          {/* Integrated Search Input Pill */}
          <View style={styles.searchBar}>
            <Search size={18} color="#64748B" style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by title, author, barcode..."
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={(val) => {
                setSearchQuery(val);
                setShowSuggestions(val.trim().length > 0);
              }}
              onFocus={() => {
                if (searchQuery.trim().length > 0) {
                  setShowSuggestions(true);
                }
              }}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  setSearchQuery('');
                  setShowSuggestions(false);
                }}
                hitSlop={8}
                style={styles.clearBtn}
              >
                <X size={16} color="#64748B" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity activeOpacity={0.7} style={styles.scanBtn}>
                <ScanBarcode size={21} color="#0F172A" />
              </TouchableOpacity>
            )}
          </View>

          {showSuggestions && searchQuery.trim().length > 0 && (
            <View style={styles.suggestionsBox}>
              {searchSuggestions.length > 0 ? (
                searchSuggestions.map((book, sIdx) => {
                  const isAvail = (book.available ?? 0) > 0;
                  const trimmedQuery = searchQuery.trim();
                  const qLower = trimmedQuery.toLowerCase();
                  const matchedMeta =
                    trimmedQuery.length > 0
                      ? book.barcode && book.barcode.toLowerCase().includes(qLower)
                        ? { label: 'Barcode', value: book.barcode }
                        : book.accession && book.accession.toLowerCase().includes(qLower)
                          ? { label: 'Accession', value: book.accession }
                          : book.isbn && book.isbn.toLowerCase().includes(qLower)
                            ? { label: 'ISBN', value: book.isbn }
                            : null
                      : null;

                  return (
                    <TouchableOpacity
                      key={book._id || book.id || `${book.title}_${sIdx}`}
                      style={[
                        styles.suggestionRow,
                        sIdx === searchSuggestions.length - 1 && styles.suggestionRowLast,
                      ]}
                      activeOpacity={0.75}
                      onPress={() => {
                        setSelectedBook(book);
                        setShowSuggestions(false);
                      }}
                    >
                      <BookOpen size={15} color="#0047BA" style={{ marginRight: 10, marginTop: 2 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.suggestionTitle}>
                          {renderHighlightedText(book.title || '', trimmedQuery, styles.searchHighlight)}
                        </Text>
                        <Text style={styles.suggestionSub}>
                          {renderHighlightedText(
                            book.author || 'Central Library',
                            trimmedQuery,
                            styles.searchHighlight
                          )}
                          {book.category ? ' • ' : ''}
                          {book.category
                            ? renderHighlightedText(book.category, trimmedQuery, styles.searchHighlight)
                            : null}
                        </Text>
                        {matchedMeta ? (
                          <Text style={styles.suggestionMatchMeta}>
                            {matchedMeta.label}:{' '}
                            {renderHighlightedText(
                              matchedMeta.value,
                              trimmedQuery,
                              styles.searchHighlight
                            )}
                          </Text>
                        ) : null}
                      </View>
                      <View
                        style={[
                          styles.suggestionBadge,
                          { backgroundColor: isAvail ? '#DCFCE7' : '#FEE2E2' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.suggestionBadgeText,
                            { color: isAvail ? '#15803D' : '#B91C1C' },
                          ]}
                        >
                          {isAvail ? `${book.available} avail` : 'Issued'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <View style={styles.suggestionEmptyRow}>
                  <Text style={styles.suggestionEmptyText}>
                    No matching books for &ldquo;{searchQuery.trim()}&rdquo;
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </View>

      {/* 2. THREE SUMMARY METRIC CARDS (Total Books, Available, Issued) */}
      {SHOW_SUMMARY_METRICS && (
        <View style={styles.metricsRow}>
          {/* Card 1: Total Books */}
          <View style={[styles.metricCard, styles.metricCardBlue]}>
            <View style={styles.metricIconWrap}>
              <BookOpen size={22} color="#0047BA" />
            </View>
            <Text style={styles.metricNumber}>{totalBooksCount.toLocaleString()}</Text>
            <Text style={styles.metricLabel}>Total Books</Text>
          </View>

          {/* Card 2: Available */}
          <View style={[styles.metricCard, styles.metricCardGreen]}>
            <View style={styles.metricIconWrap}>
              <Layers size={22} color="#16A34A" />
            </View>
            <Text style={styles.metricNumber}>{availableBooksCount.toLocaleString()}</Text>
            <Text style={styles.metricLabel}>Available</Text>
          </View>

          {/* Card 3: Issued */}
          <View style={[styles.metricCard, styles.metricCardOrange]}>
            <View style={styles.metricIconWrap}>
              <User size={22} color="#EA580C" />
            </View>
            <Text style={styles.metricNumber}>{issuedBooksCount.toLocaleString()}</Text>
            <Text style={styles.metricLabel}>Issued</Text>
          </View>
        </View>
      )}

      {/* 3. CATEGORIES SECTION */}
      {SHOW_CATEGORIES && (
        <View style={styles.categoriesSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Categories</Text>
            <TouchableOpacity
              onPress={() => setShowAllCategoriesModal(true)}
              activeOpacity={0.7}
              style={styles.viewAllBtn}
            >
              <Text style={styles.viewAllText}>View All →</Text>
            </TouchableOpacity>
          </View>

          {/* 4 Category Tiles Row */}
          <View style={styles.categoryTilesRow}>
            {PRIMARY_CATEGORIES.map((cat) => {
              const isSelected = selectedCategory.toLowerCase() === cat.id.toLowerCase();
              const IconComp = cat.icon;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[
                    styles.categoryTile,
                    { backgroundColor: cat.bgColor },
                    isSelected && styles.categoryTileSelected,
                  ]}
                  onPress={() => handleCategoryPress(cat.id)}
                  activeOpacity={0.8}
                >
                  <View style={styles.categoryTileIconBox}>
                    <IconComp size={24} color={cat.iconColor} />
                  </View>
                  <Text
                    style={[
                      styles.categoryTileLabel,
                      isSelected && styles.categoryTileLabelSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.filterControlsCard}>
        <View style={styles.availabilityRow}>
          {AVAILABILITY_OPTIONS.map((option) => {
            const active = availabilityFilter === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => {
                  hasInteractedRef.current = true;
                  setAvailabilityFilter(option.value);
                }}
                activeOpacity={0.8}
                style={[styles.availPill, active && styles.availPillActive]}
              >
                {option.value === 'available' ? (
                  <View style={[styles.statusDot, { backgroundColor: '#16A34A' }]} />
                ) : option.value === 'issued' ? (
                  <View style={[styles.statusDot, { backgroundColor: '#DC2626' }]} />
                ) : null}
                <Text
                  style={[
                    styles.availPillText,
                    active
                      ? option.value === 'available'
                        ? { color: '#15803D' }
                        : option.value === 'issued'
                          ? { color: '#DC2626' }
                          : { color: '#0F172A' }
                      : undefined,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.dropdownRow}>
          {shelvesList.length > 0 ? (
            <TouchableOpacity
              style={styles.filterDropdownBtn}
              onPress={() => setShowShelvesModal(true)}
              activeOpacity={0.75}
            >
              <MapPin size={13} color="#64748B" />
              <Text style={styles.filterDropdownText} numberOfLines={1}>
                {selectedShelf === 'all' ? 'All Shelves' : selectedShelf}
              </Text>
              <ChevronDown size={13} color="#64748B" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.filterDropdownBtn}
            onPress={() => setShowSortModal(true)}
            activeOpacity={0.75}
          >
            <ArrowUpDown size={13} color="#64748B" />
            <Text style={styles.filterDropdownText} numberOfLines={1}>
              {activeSortLabel}
            </Text>
            <ChevronDown size={13} color="#64748B" />
          </TouchableOpacity>
        </View>
      </View>

      {hasActiveFilters ? (
        <View style={styles.resetRow}>
          <Text style={styles.resultsCountText}>
            Showing {books.length} of {totalMatchingBooks} catalog books
          </Text>
          <TouchableOpacity onPress={resetFilters} hitSlop={6}>
            <Text style={styles.resetFilterText}>Clear Filters</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.recentBooksSection}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Library Catalog</Text>
          {catalogLoading ? <ActivityIndicator size="small" color="#0047BA" /> : null}
        </View>

        {books.length > 0 ? (
          <View style={styles.booksList}>
            {books.map((book, index) => {
              const available = book.available ?? book.available_copies ?? 0;
              const inStock = available > 0;
              return (
                <TouchableOpacity
                  key={book._id || book.id || book.accession || index}
                  style={styles.bookCard}
                  onPress={() => setSelectedBook(book)}
                  activeOpacity={0.85}
                >
                  <View
                    style={[
                      styles.bookIconBox,
                      index % 2 === 0 ? styles.bookIconBoxBlue : styles.bookIconBoxPurple,
                    ]}
                  >
                    {index % 2 === 0 ? (
                      <BookMarked size={21} color="#0052CC" />
                    ) : (
                      <BookOpen size={21} color="#7C3AED" />
                    )}
                  </View>
                  <View style={styles.bookInfoCol}>
                    <Text style={styles.bookTitle} numberOfLines={2}>
                      {renderHighlightedText(book.title || '', searchQuery, styles.searchHighlight)}
                    </Text>
                    <Text style={styles.bookAuthor} numberOfLines={1}>
                      by{' '}
                      <Text style={styles.authorName}>
                        {renderHighlightedText(
                          book.author || 'Author',
                          searchQuery,
                          styles.searchHighlight
                        )}
                      </Text>
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.copiesPill,
                      inStock ? styles.copiesPillGreen : styles.copiesPillRed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.copiesPillText,
                        inStock ? styles.copiesPillTextGreen : styles.copiesPillTextRed,
                      ]}
                    >
                      {inStock ? `${available} ${available === 1 ? 'Copy' : 'Copies'}` : 'Issued'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <BookOpen size={36} color="#94A3B8" />
            <Text style={styles.emptyTitle}>
              {hasActiveFilters ? 'No Matching Books Found' : 'No Books Found'}
            </Text>
            <Text style={styles.emptySub}>
              {hasActiveFilters
                ? 'No catalog books match these filters. Try clearing some filters.'
                : 'There are currently no books cataloged in the library database.'}
            </Text>
            {hasActiveFilters ? (
              <TouchableOpacity style={styles.resetBtn} onPress={resetFilters} activeOpacity={0.8}>
                <Text style={styles.resetBtnText}>Clear Search &amp; Filters</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {totalPages > 1 ? (
          <View style={styles.paginationCard}>
            <Text style={styles.paginationText}>
              Page <Text style={styles.paginationBold}>{currentPage}</Text> of{' '}
              <Text style={styles.paginationBold}>{totalPages}</Text> ({totalMatchingBooks} books)
            </Text>
            <View style={styles.paginationBtnRow}>
              <TouchableOpacity
                onPress={() => handlePageChange(currentPage - 1)}
                disabled={currentPage <= 1 || catalogLoading}
                style={[
                  styles.pageNavBtn,
                  (currentPage <= 1 || catalogLoading) && styles.pageNavBtnDisabled,
                ]}
                activeOpacity={0.75}
              >
                <ChevronLeft size={14} color="#334155" />
                <Text style={styles.pageNavBtnText}>Previous</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handlePageChange(currentPage + 1)}
                disabled={currentPage >= totalPages || catalogLoading}
                style={[
                  styles.pageNavBtn,
                  (currentPage >= totalPages || catalogLoading) && styles.pageNavBtnDisabled,
                ]}
                activeOpacity={0.75}
              >
                <Text style={styles.pageNavBtnText}>Next</Text>
                <ChevronRight size={14} color="#334155" />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>

      {/* ACTIVE FILTER RESET ROW (when searching or category selected) */}
      {(searchQuery.trim().length > 0 || selectedCategory !== 'all') && (
        <View style={styles.resetRow}>
          <Text style={styles.resultsCountText}>
            Showing {filteredBooks.length} {filteredBooks.length === 1 ? 'history record' : 'history records'}
            {selectedCategory !== 'all' ? ` in ${selectedCategory}` : ''}
          </Text>
          <TouchableOpacity onPress={resetFilters} hitSlop={6}>
            <Text style={styles.resetFilterText}>Clear Filters</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 4. BOOKS HISTORY SECTION (Student-specific taken books only) */}
      <View style={styles.recentBooksSection}>
        <Text style={styles.sectionTitle}>Books History</Text>

        {filteredBooks.length > 0 ? (
          <View style={styles.booksList}>
            {filteredBooks.map((book, idx) => {
              const rawStatus = String(book.status || (book.returnedAt ? 'Returned' : 'Issued')).trim();
              const lowerStatus = rawStatus.toLowerCase();
              const isReturned = lowerStatus.includes('return');
              const isOverdue = lowerStatus.includes('overdue');
              const isEven = idx % 2 === 0;
              const takenLabel = formatLibraryDate(book.issuedAt);
              const returnedLabel = formatLibraryDate(book.returnedAt);
              const dueLabel = formatLibraryDate(book.dueDate);

              return (
                <TouchableOpacity
                  key={book._id || book.id || book.accession || idx}
                  style={styles.bookCard}
                  onPress={() => setSelectedBook(book)}
                  activeOpacity={0.85}
                >
                  {/* Left Book Graphic/Icon Box */}
                  <View
                    style={[
                      styles.bookIconBox,
                      isEven ? styles.bookIconBoxBlue : styles.bookIconBoxPurple,
                    ]}
                  >
                    {isEven ? (
                      <BookMarked size={22} color="#0052CC" />
                    ) : (
                      <BookOpen size={22} color="#7C3AED" />
                    )}
                  </View>

                  {/* Center Info Column */}
                  <View style={styles.bookInfoCol}>
                    <Text style={styles.bookTitle}>
                      {renderHighlightedText(book.title || '', searchQuery, styles.searchHighlight)}
                    </Text>
                    <Text style={styles.bookAuthor} numberOfLines={1}>
                      by{' '}
                      <Text style={styles.authorName}>
                        {renderHighlightedText(
                          book.author || 'Author',
                          searchQuery,
                          styles.searchHighlight
                        )}
                      </Text>
                    </Text>
                    {(takenLabel || returnedLabel || dueLabel) ? (
                      <Text style={styles.historyDateText} numberOfLines={1}>
                        {takenLabel ? `Taken: ${takenLabel}` : ''}
                        {takenLabel && (returnedLabel || dueLabel) ? ' • ' : ''}
                        {isReturned && returnedLabel
                          ? `Returned: ${returnedLabel}`
                          : !isReturned && dueLabel
                            ? `Due: ${dueLabel}`
                            : ''}
                      </Text>
                    ) : null}
                  </View>

                  {/* Right Status Pill */}
                  <View
                    style={[
                      styles.copiesPill,
                      isReturned
                        ? styles.copiesPillGreen
                        : isOverdue
                          ? styles.copiesPillRed
                          : styles.copiesPillAmber,
                    ]}
                  >
                    <Text
                      style={[
                        styles.copiesPillText,
                        isReturned
                          ? styles.copiesPillTextGreen
                          : isOverdue
                            ? styles.copiesPillTextRed
                            : styles.copiesPillTextAmber,
                      ]}
                    >
                      {rawStatus}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : booksHistory.length === 0 ? (
          <View style={styles.emptyCard}>
            <BookOpen size={36} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No books taken</Text>
            <Text style={styles.emptySub}>
              You have not taken any books from the library yet.
            </Text>
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <BookOpen size={36} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No Matching Books Found</Text>
            <Text style={styles.emptySub}>
              No taken books matched &ldquo;{searchQuery || selectedCategory}&rdquo;. Try another search keyword.
            </Text>
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={resetFilters}
              activeOpacity={0.8}
            >
              <Text style={styles.resetBtnText}>Clear Search</Text>
            </TouchableOpacity>
          </View>
        )}

      </View>

      {/* 5. VIEW ALL CATEGORIES MODAL */}
      <Modal
        visible={showAllCategoriesModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAllCategoriesModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalHeading}>Library Categories</Text>
              <TouchableOpacity
                style={styles.modalCloseIconBtnInline}
                onPress={() => setShowAllCategoriesModal(false)}
                hitSlop={8}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.categoryModalList}
            >
              <TouchableOpacity
                style={[
                  styles.categoryModalItem,
                  selectedCategory === 'all' && styles.categoryModalItemActive,
                ]}
                onPress={() => {
                  hasInteractedRef.current = true;
                  setSelectedCategory('all');
                  setShowAllCategoriesModal(false);
                }}
              >
                <Text
                  style={[
                    styles.categoryModalItemText,
                    selectedCategory === 'all' && styles.categoryModalItemTextActive,
                  ]}
                >
                  All Categories
                </Text>
              </TouchableOpacity>

              {categoriesList.map((cat) => {
                const isSelected = selectedCategory.toLowerCase() === cat.name.toLowerCase();
                return (
                  <TouchableOpacity
                    key={cat.name}
                    style={[
                      styles.categoryModalItem,
                      isSelected && styles.categoryModalItemActive,
                    ]}
                    onPress={() => {
                      hasInteractedRef.current = true;
                      setSelectedCategory(cat.name);
                      setShowAllCategoriesModal(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.categoryModalItemText,
                        isSelected && styles.categoryModalItemTextActive,
                      ]}
                    >
                      {cat.name}
                      {cat.count !== undefined ? ` (${cat.count})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* SHELVES MODAL */}
      <Modal
        visible={showShelvesModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowShelvesModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalHeading}>Select Shelf / Stack</Text>
              <TouchableOpacity
                style={styles.modalCloseIconBtnInline}
                onPress={() => setShowShelvesModal(false)}
                hitSlop={8}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.categoryModalList}
            >
              <TouchableOpacity
                style={[
                  styles.categoryModalItem,
                  selectedShelf === 'all' && styles.categoryModalItemActive,
                ]}
                onPress={() => {
                  hasInteractedRef.current = true;
                  setSelectedShelf('all');
                  setShowShelvesModal(false);
                }}
              >
                <Text
                  style={[
                    styles.categoryModalItemText,
                    selectedShelf === 'all' && styles.categoryModalItemTextActive,
                  ]}
                >
                  All Shelves / Stacks
                </Text>
              </TouchableOpacity>
              {shelvesList.map((sh) => {
                const isSelected = selectedShelf === sh;
                return (
                  <TouchableOpacity
                    key={sh}
                    style={[
                      styles.categoryModalItem,
                      isSelected && styles.categoryModalItemActive,
                    ]}
                    onPress={() => {
                      hasInteractedRef.current = true;
                      setSelectedShelf(sh);
                      setShowShelvesModal(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.categoryModalItemText,
                        isSelected && styles.categoryModalItemTextActive,
                      ]}
                    >
                      {sh}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* SORT MODAL */}
      <Modal
        visible={showSortModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSortModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalHeading}>Sort Books By</Text>
              <TouchableOpacity
                style={styles.modalCloseIconBtnInline}
                onPress={() => setShowSortModal(false)}
                hitSlop={8}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
            <View style={styles.categoryModalList}>
              {SORT_OPTIONS.map((opt) => {
                const isSelected = sortBy === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.categoryModalItem,
                      isSelected && styles.categoryModalItemActive,
                    ]}
                    onPress={() => {
                      hasInteractedRef.current = true;
                      setSortBy(opt.value);
                      setShowSortModal(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.categoryModalItemText,
                        isSelected && styles.categoryModalItemTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      {/* 6. BOOK DETAILS & COPY-BY-COPY MODAL (Matching Web Library.jsx) */}
      <Modal
        visible={!!selectedBook}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBook(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <TouchableOpacity
              style={styles.modalCloseIconBtn}
              onPress={() => setSelectedBook(null)}
              hitSlop={8}
            >
              <X size={18} color="#64748B" />
            </TouchableOpacity>

            {selectedBook ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.modalBookHeader}>
                  <View style={styles.modalBadgeRow}>
                    <View style={styles.modalCategoryBadge}>
                      <Text style={styles.modalCategoryBadgeText}>
                        {selectedBook.category || 'General'}
                      </Text>
                    </View>
                    {selectedBook.accession ? (
                      <Text style={styles.modalAccessionTop}>
                        Acc: {selectedBook.accession}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={styles.modalBookTitle}>{selectedBook.title}</Text>
                  <Text style={styles.modalBookAuthor}>
                    Author:{' '}
                    <Text style={styles.modalAuthorBold}>
                      {selectedBook.author || 'Unknown'}
                    </Text>
                  </Text>
                </View>

                {/* Circulation details for a student's issued-book history */}
                {selectedBook.issuedAt || selectedBook.dueDate || selectedBook.returnedAt ? (
                  (() => {
                    const status = String(
                      selectedBook.status ||
                        (selectedBook.returnedAt ? 'Returned' : 'Issued')
                    );
                    const isReturned = status.toLowerCase().includes('return');
                    const isOverdue = status.toLowerCase().includes('overdue');
                    const dateDetails = [
                      selectedBook.issuedAt
                        ? `Taken: ${formatLibraryDate(selectedBook.issuedAt)}`
                        : '',
                      selectedBook.dueDate && !isReturned
                        ? `Due: ${formatLibraryDate(selectedBook.dueDate)}`
                        : '',
                      selectedBook.returnedAt && isReturned
                        ? `Returned: ${formatLibraryDate(selectedBook.returnedAt)}`
                        : '',
                    ].filter(Boolean);
                    const tone = isReturned
                      ? { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', color: '#065F46' }
                      : isOverdue
                        ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA', color: '#991B1B' }
                        : { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', color: '#92400E' };
                    return (
                      <View
                        style={[
                          styles.modalStockCallout,
                          {
                            backgroundColor: tone.backgroundColor,
                            borderColor: tone.borderColor,
                          },
                        ]}
                      >
                        {isReturned ? (
                          <CheckCircle2 size={18} color="#059669" />
                        ) : (
                          <AlertCircle size={18} color={isOverdue ? '#DC2626' : '#D97706'} />
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.modalStockTitle, { color: tone.color }]}>
                            Status: {status}
                          </Text>
                          <Text style={styles.modalStockSub}>
                            {dateDetails.join(' • ') || 'Issued to your student library account'}
                          </Text>
                        </View>
                      </View>
                    );
                  })()
                ) : (() => {
                  const avail = selectedBook.available ?? selectedBook.available_copies ?? 0;
                  const total = selectedBook.total ?? avail;
                  const isAvail = avail > 0;
                  return (
                    <View
                      style={[
                        styles.modalStockCallout,
                        {
                          backgroundColor: isAvail ? '#ECFDF5' : '#FEE2E2',
                          borderColor: isAvail ? '#A7F3D0' : '#FECACA',
                        },
                      ]}
                    >
                      {isAvail ? (
                        <CheckCircle2 size={18} color="#059669" />
                      ) : (
                        <AlertCircle size={18} color="#DC2626" />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.modalStockTitle,
                            { color: isAvail ? '#065F46' : '#991B1B' },
                          ]}
                        >
                          {isAvail
                            ? `${avail} of ${total} Copies Available`
                            : 'Currently Checked Out (0 Available)'}
                        </Text>
                        <Text
                          style={[
                            styles.modalStockSub,
                            { color: isAvail ? '#047857' : '#B91C1C' },
                          ]}
                        >
                          {isAvail
                            ? 'Ready for issue at the Central Library Circulation Desk'
                            : 'All copies are currently checked out.'}
                        </Text>
                      </View>
                    </View>
                  );
                })()}

                {/* 6-Field Metadata Grid (Matching Web Library.jsx) */}
                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Shelf / Stack</Text>
                    <View style={styles.detailItemValRow}>
                      <MapPin size={12} color="#0052CC" />
                      <Text style={styles.detailItemVal} numberOfLines={1}>
                        {selectedBook.shelf || 'Central Stack'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Publisher</Text>
                    <View style={styles.detailItemValRow}>
                      <Building2 size={12} color="#0052CC" />
                      <Text style={styles.detailItemVal} numberOfLines={1}>
                        {selectedBook.publisher || 'Institutional Press'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Edition</Text>
                    <Text style={styles.detailItemVal} numberOfLines={1}>
                      {selectedBook.edition || 'Standard Edition'}
                    </Text>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>ISBN</Text>
                    <Text style={styles.detailItemVal} numberOfLines={1}>
                      {selectedBook.isbn || 'N/A'}
                    </Text>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Master Barcode</Text>
                    <View style={styles.detailItemValRow}>
                      <Barcode size={12} color="#0052CC" />
                      <Text style={styles.detailItemVal} numberOfLines={1}>
                        {selectedBook.barcode || 'N/A'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Availability</Text>
                    <Text
                      style={[
                        styles.detailItemVal,
                        {
                          color:
                            (selectedBook.available ?? selectedBook.available_copies ?? 0) > 0
                              ? '#15803D'
                              : '#DC2626',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedBook.available ?? selectedBook.available_copies ?? 0} of{' '}
                      {selectedBook.total ?? selectedBook.available ?? 0} Available
                    </Text>
                  </View>
                </View>

                {/* Copy-by-Copy Status Details (Matching Web Library.jsx) */}
                <View style={styles.copiesSection}>
                  <View style={styles.copiesSectionHeader}>
                    <View style={styles.copiesTitleRow}>
                      <Layers size={15} color="#0047BA" />
                      <Text style={styles.copiesSectionTitle}>Copy-by-Copy Status Details</Text>
                    </View>
                    <Text style={styles.copiesCountLabel}>
                      {selectedBook.copies_detail?.length || selectedBook.total || 0} Total Copies
                    </Text>
                  </View>

                  {Array.isArray(selectedBook.copies_detail) &&
                  selectedBook.copies_detail.length > 0 ? (
                    <View style={styles.copiesListBox}>
                      {selectedBook.copies_detail.map((copy, cIdx) => {
                        const isCopyAvail =
                          String(copy.status || 'Available').toLowerCase() === 'available';
                        return (
                          <View
                            key={cIdx}
                            style={[
                              styles.copyRow,
                              cIdx === selectedBook.copies_detail!.length - 1 && styles.copyRowLast,
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.copyMainText}>
                                #{copy.copy_number || cIdx + 1} •{' '}
                                {copy.serial_no || `SN-${cIdx + 1}`}
                              </Text>
                              <Text style={styles.copySubText}>
                                {copy.accession || selectedBook.accession || 'N/A'}
                                {copy.barcode ? ` • ${copy.barcode}` : ''}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.copyStatusPill,
                                { backgroundColor: isCopyAvail ? '#DCFCE7' : '#FEF3C7' },
                              ]}
                            >
                              <View
                                style={[
                                  styles.statusDot,
                                  { backgroundColor: isCopyAvail ? '#16A34A' : '#D97706' },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.copyStatusText,
                                  { color: isCopyAvail ? '#15803D' : '#B45309' },
                                ]}
                              >
                                {copy.status || 'Available'}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={styles.copiesFallbackBox}>
                      <Text style={styles.copiesFallbackText}>
                        No individual copy barcodes have been registered for this title yet.
                      </Text>
                      {(selectedBook.available ?? selectedBook.available_copies ?? 0) > 0 ? (
                        <Text style={styles.copiesFallbackAvail}>
                          {selectedBook.available ?? selectedBook.available_copies} copies are
                          registered in the main stack.
                        </Text>
                      ) : (
                        <Text style={styles.copiesFallbackOut}>
                          All copies currently checked out.
                        </Text>
                      )}
                    </View>
                  )}
                </View>

                <View style={styles.circulationHintRow}>
                  <HelpCircle size={13} color="#64748B" />
                  <Text style={styles.circulationHintText}>
                    Visit the central circulation desk to borrow physical copies.
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.modalDoneBtn}
                  onPress={() => setSelectedBook(null)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalDoneBtnText}>Close</Text>
                </TouchableOpacity>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  noticeCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
  },
  noticeTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400E',
  },
  noticeSub: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 16,
  },
  unmappedNoticeCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 14,
    padding: 12,
  },
  unmappedNoticeTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  unmappedNoticeSub: {
    fontSize: 11,
    color: '#1D4ED8',
    marginTop: 2,
    lineHeight: 16,
  },

  // 1. HERO BANNER CARD
  heroCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0047BA',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
    position: 'relative',
  },
  heroBgImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  heroCardContent: {
    padding: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  heroTextContainer: {
    flex: 1,
  },
  heroOverlay: {
    padding: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  libraryBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    marginBottom: 8,
  },
  libraryBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  heroSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 17,
    marginTop: 4,
    marginBottom: 14,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 42,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  searchIcon: {
    flexShrink: 0,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    color: '#0F172A',
    paddingVertical: 6,
    fontWeight: '500',
  },
  clearBtn: {
    padding: 4,
  },
  scanBtn: {
    padding: 4,
  },
  suggestionsBox: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionRowLast: {
    borderBottomWidth: 0,
  },
  suggestionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  suggestionSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 2,
  },
  suggestionMatchMeta: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  suggestionBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginLeft: 8,
  },
  suggestionBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  suggestionEmptyRow: {
    padding: 12,
  },
  suggestionEmptyText: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
  },

  // 2. THREE SUMMARY METRIC CARDS
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  metricCardBlue: {
    backgroundColor: '#EFF6FF',
  },
  metricCardGreen: {
    backgroundColor: '#F0FDF4',
    borderColor: '#DCFCE7',
  },
  metricCardOrange: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FFEDD5',
  },
  metricIconWrap: {
    marginBottom: 4,
  },
  metricNumber: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
    marginTop: 1,
  },

  // 3. CATEGORIES SECTION
  categoriesSection: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  viewAllBtn: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  categoryTilesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryTile: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  categoryTileSelected: {
    borderWidth: 2,
    borderColor: '#0047BA',
  },
  categoryTileIconBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTileLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    marginTop: 6,
  },
  categoryTileLabelSelected: {
    color: '#0F766E',
  },

  // FILTER & SORT CONTROLS
  filterControlsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    gap: 8,
  },
  availabilityRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  availPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    borderRadius: 8,
  },
  availPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  availPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dropdownRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterDropdownBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  filterDropdownText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#334155',
  },

  // ACTIVE FILTER RESET ROW
  resetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  resultsCountText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },
  resetFilterText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0047BA',
  },

  // 4. RECENT BOOKS SECTION
  recentBooksSection: {
    gap: 10,
  },
  booksList: {
    gap: 10,
  },
  bookCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bookIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookIconBoxBlue: {
    backgroundColor: '#F0FDFA',
  },
  bookIconBoxPurple: {
    backgroundColor: '#F3E8FF',
  },
  bookInfoCol: {
    flex: 1,
  },
  bookTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 18,
  },
  bookAuthor: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  historyDateText: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 3,
  },
  authorName: {
    color: '#334155',
    fontWeight: '600',
  },
  searchHighlight: {
    backgroundColor: '#FEF08A',
    color: '#0F172A',
    fontWeight: '800',
  },
  copiesPill: {
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 999,
  },
  copiesPillGreen: {
    backgroundColor: '#DCFCE7',
  },
  copiesPillRed: {
    backgroundColor: '#FEE2E2',
  },
  copiesPillAmber: {
    backgroundColor: '#FEF3C7',
  },
  copiesPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  copiesPillTextGreen: {
    color: '#15803D',
  },
  copiesPillTextRed: {
    color: '#B91C1C',
  },
  copiesPillTextAmber: {
    color: '#B45309',
  },

  // EMPTY STATE
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    marginTop: 4,
  },
  emptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
  },
  resetBtn: {
    marginTop: 6,
    backgroundColor: '#0047BA',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  resetBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  // PAGINATION
  paginationCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    alignItems: 'center',
  },
  paginationText: {
    fontSize: 12,
    color: '#64748B',
  },
  paginationBold: {
    fontWeight: '700',
    color: '#0F172A',
  },
  paginationBtnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  pageNavBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  pageNavBtnDisabled: {
    opacity: 0.45,
  },
  pageNavBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },

  // MODALS
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    maxHeight: '85%',
    position: 'relative',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 10,
  },
  modalHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalCloseIconBtnInline: {
    padding: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  modalCloseIconBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    zIndex: 10,
  },
  categoryModalList: {
    gap: 6,
  },
  categoryModalItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  categoryModalItemActive: {
    backgroundColor: '#0047BA',
    borderColor: '#0047BA',
  },
  categoryModalItemText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  categoryModalItemTextActive: {
    color: '#0047BA',
  },

  // BOOK DETAILS MODAL
  modalBookHeader: {
    paddingRight: 32,
    marginBottom: 12,
  },
  modalBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  modalCategoryBadge: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  modalCategoryBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0052CC',
  },
  modalAccessionTop: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  modalBookTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 22,
  },
  modalBookAuthor: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 4,
  },
  modalAuthorBold: {
    fontWeight: '700',
    color: '#0F172A',
  },
  modalStockCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  modalStockTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalStockSub: {
    fontSize: 10.5,
    marginTop: 1,
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  detailItem: {
    width: '48%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 8,
  },
  detailItemLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  detailItemValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  detailItemVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  copiesSection: {
    gap: 8,
    marginBottom: 12,
  },
  copiesSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  copiesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copiesSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  copiesCountLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  copiesListBox: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    overflow: 'hidden',
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  copyRowLast: {
    borderBottomWidth: 0,
  },
  copyMainText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  copySubText: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  copyStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  copyStatusText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  copiesFallbackBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  copiesFallbackText: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
  },
  copiesFallbackAvail: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#15803D',
    marginTop: 4,
  },
  copiesFallbackOut: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#DC2626',
    marginTop: 4,
  },
  circulationHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  circulationHintText: {
    flex: 1,
    fontSize: 11,
    color: '#64748B',
  },
  modalDoneBtn: {
    backgroundColor: '#0047BA',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalDoneBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  cleanSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    height: 46,
    gap: 10,
    marginBottom: 14,
  },
  cleanSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0B1E36',
    paddingVertical: 0,
  },
  cleanBooksCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cleanCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  cleanTealBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  cleanCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0B1E36',
  },
  cleanFineLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0F766E',
  },
  cleanBookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  cleanBookDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  cleanBookTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#0B1E36',
    marginBottom: 3,
  },
  cleanBookSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  cleanViewBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 14,
  },
  cleanViewBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
