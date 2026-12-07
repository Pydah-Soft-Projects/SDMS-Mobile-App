import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Image,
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
  ArrowRight,
  ScanBarcode,
  BookMarked,
} from 'lucide-react-native';

export interface BookItem {
  _id?: string;
  id?: string;
  title: string;
  author: string;
  category?: string;
  shelf?: string;
  total?: number;
  available?: number;
  available_copies?: number;
  publisher?: string;
  edition?: string;
  accession?: string;
  barcode?: string;
  isbn?: string;
  status?: string;
  issuedAt?: string | null;
  dueDate?: string | null;
  returnedAt?: string | null;
  fine?: number;
}

const formatLibraryDate = (val?: string | null): string => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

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

interface StudentLibraryViewProps {
  data: any;
  onRefresh?: () => void;
}

// 4 Primary Category Tiles matching reference image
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
    borderColor: '#DCFCE7',
  },
  {
    id: 'Computers',
    label: 'Computers',
    icon: Monitor,
    iconColor: '#D97706',
    bgColor: '#FFF7ED',
    borderColor: '#FFEDD5',
  },
  {
    id: 'Science',
    label: 'Science',
    icon: FlaskConical,
    iconColor: '#9333EA',
    bgColor: '#FAF5FF',
    borderColor: '#F3E8FF',
  },
];

const SHOW_SUMMARY_METRICS: boolean = false;
const SHOW_CATEGORIES: boolean = false;

export default function StudentLibraryView({ data }: StudentLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBook, setSelectedBook] = useState<BookItem | null>(null);
  const [showAllCategoriesModal, setShowAllCategoriesModal] = useState(false);

  // 1. Normalize catalog books list (used for search suggestions only)
  const books: BookItem[] = useMemo(() => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.books)) return data.books;
    if (data.data && Array.isArray(data.data.books)) return data.data.books;
    if (data.data && Array.isArray(data.data)) return data.data;
    return [];
  }, [data]);

  // 1b. Logged-in student's taken books history only (no fallback sample data)
  const booksHistory: BookItem[] = useMemo(() => {
    if (!data) return [];
    if (Array.isArray(data.history)) return data.history;
    if (data.data && Array.isArray(data.data.history)) return data.data.history;
    return [];
  }, [data]);

  // 2. Metrics (Total Books, Available, Issued)
  const totalBooksCount = useMemo(() => {
    if (data?.stats?.totalCopies) return data.stats.totalCopies;
    if (data?.stats?.totalTitles) return data.stats.totalTitles;
    return 1248;
  }, [data]);

  const availableBooksCount = useMemo(() => {
    if (data?.stats?.availableCopies !== undefined && data?.stats?.availableCopies !== null) {
      return data.stats.availableCopies;
    }
    return 972;
  }, [data]);

  const issuedBooksCount = useMemo(() => {
    const diff = totalBooksCount - availableBooksCount;
    return diff > 0 ? diff : 276;
  }, [totalBooksCount, availableBooksCount]);

  // 3. Derive distinct categories list
  const allCategoriesList = useMemo(() => {
    const rawCategories: any[] = data?.categories || [];
    const catSet = new Set<string>(['General', 'Diploma', 'Computers', 'Science']);
    if (rawCategories.length > 0) {
      rawCategories.forEach((c) => {
        const name = typeof c === 'string' ? c : c.name || '';
        if (name.trim()) catSet.add(name.trim());
      });
    }
    books.forEach((b) => {
      if (b.category && b.category.trim()) catSet.add(b.category.trim());
    });
    return Array.from(catSet);
  }, [data, books]);

  // 4. Filtered student books history based on Search Query
  const filteredBooks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return booksHistory.filter((book) => {
      if (selectedCategory !== 'all') {
        const bookCat = (book.category || '').toLowerCase();
        if (!bookCat.includes(selectedCategory.toLowerCase())) return false;
      }

      if (query) {
        const matchTitle = (book.title || '').toLowerCase().includes(query);
        const matchAuthor = (book.author || '').toLowerCase().includes(query);
        const matchCategory = (book.category || '').toLowerCase().includes(query);
        const matchShelf = (book.shelf || '').toLowerCase().includes(query);
        const matchBarcode = (book.barcode || '').toLowerCase().includes(query);
        const matchAccession = (book.accession || '').toLowerCase().includes(query);
        const matchIsbn = (book.isbn || '').toLowerCase().includes(query);
        const matchStatus = (book.status || '').toLowerCase().includes(query);
        return (
          matchTitle ||
          matchAuthor ||
          matchCategory ||
          matchShelf ||
          matchBarcode ||
          matchAccession ||
          matchIsbn ||
          matchStatus
        );
      }

      return true;
    });
  }, [booksHistory, searchQuery, selectedCategory]);

  const searchSuggestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    const sourceList = books.length > 0 ? books : booksHistory;
    const scored: Array<{ book: BookItem; score: number }> = [];
    for (const book of sourceList) {
      const title = (book.title || '').toLowerCase();
      const author = (book.author || '').toLowerCase();
      const category = (book.category || '').toLowerCase();
      const barcode = (book.barcode || '').toLowerCase();
      const accession = (book.accession || '').toLowerCase();
      const isbn = (book.isbn || '').toLowerCase();

      let score = 0;
      if (title.startsWith(query)) score = 4;
      else if (title.includes(query)) score = 3;
      else if (author.startsWith(query) || author.includes(query)) score = 2;
      else if (
        category.includes(query) ||
        barcode.includes(query) ||
        accession.includes(query) ||
        isbn.includes(query)
      ) {
        score = 1;
      }

      if (score > 0) {
        scored.push({ book, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 6).map((item) => item.book);
  }, [books, booksHistory, searchQuery]);

  const resetFilters = () => {
    setSearchQuery('');
    setShowSuggestions(false);
    setSelectedCategory('all');
  };

  const handleCategoryPress = (catId: string) => {
    if (selectedCategory === catId) {
      setSelectedCategory('all');
    } else {
      setSelectedCategory(catId);
    }
  };

  const isConnected = data?.isConnected !== false;

  return (
    <View style={styles.container}>
      {/* Database Setup Notice (only if disconnected) */}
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

      {/* ACTIVE FILTER RESET ROW (when searching or category selected) */}
      {(searchQuery.trim().length > 0 || selectedCategory !== 'all') && (
        <View style={styles.resetRow}>
          <Text style={styles.resultsCountText}>
            Showing {filteredBooks.length} {filteredBooks.length === 1 ? 'book' : 'books'}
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
      {SHOW_CATEGORIES && (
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
                  style={styles.modalCloseIconBtn}
                  onPress={() => setShowAllCategoriesModal(false)}
                  hitSlop={8}
                >
                  <X size={18} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.categoryModalList}>
                <TouchableOpacity
                  style={[
                    styles.categoryModalItem,
                    selectedCategory === 'all' && styles.categoryModalItemActive,
                  ]}
                  onPress={() => {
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
                    All Categories ({books.length} Books)
                  </Text>
                </TouchableOpacity>

                {allCategoriesList.map((cat) => {
                  const count = books.filter(
                    (b) => (b.category || '').toLowerCase().includes(cat.toLowerCase())
                  ).length;
                  const isSelected = selectedCategory.toLowerCase() === cat.toLowerCase();

                  return (
                    <TouchableOpacity
                      key={cat}
                      style={[
                        styles.categoryModalItem,
                        isSelected && styles.categoryModalItemActive,
                      ]}
                      onPress={() => {
                        setSelectedCategory(cat);
                        setShowAllCategoriesModal(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.categoryModalItemText,
                          isSelected && styles.categoryModalItemTextActive,
                        ]}
                      >
                        {cat} ({count})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}

      {/* 6. BOOK DETAILS MODAL */}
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

            {selectedBook && (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.modalBookHeader}>
                  <View style={styles.modalCategoryBadge}>
                    <Text style={styles.modalCategoryBadgeText}>
                      {selectedBook.category || 'General'}
                    </Text>
                  </View>

                  <Text style={styles.modalBookTitle}>{selectedBook.title}</Text>
                  <Text style={styles.modalBookAuthor}>
                    by <Text style={styles.modalAuthorBold}>{selectedBook.author}</Text>
                  </Text>
                </View>

                {/* Status / Availability Callout */}
                {selectedBook.status || selectedBook.issuedAt || selectedBook.returnedAt || selectedBook.dueDate ? (
                  (() => {
                    const st = String(selectedBook.status || (selectedBook.returnedAt ? 'Returned' : 'Issued'));
                    const isRet = st.toLowerCase().includes('return');
                    const isOvd = st.toLowerCase().includes('overdue');
                    const takenStr = formatLibraryDate(selectedBook.issuedAt);
                    const dueStr = formatLibraryDate(selectedBook.dueDate);
                    const retStr = formatLibraryDate(selectedBook.returnedAt);
                    const parts: string[] = [];
                    if (takenStr) parts.push(`Taken: ${takenStr}`);
                    if (dueStr && !isRet) parts.push(`Due: ${dueStr}`);
                    if (retStr && isRet) parts.push(`Returned: ${retStr}`);

                    return (
                      <View
                        style={[
                          styles.modalStockCallout,
                          {
                            backgroundColor: isRet ? '#ECFDF5' : isOvd ? '#FEE2E2' : '#FFFBEB',
                            borderColor: isRet ? '#A7F3D0' : isOvd ? '#FECACA' : '#FDE68A',
                          },
                        ]}
                      >
                        {isRet ? (
                          <CheckCircle2 size={18} color="#059669" />
                        ) : (
                          <AlertCircle size={18} color={isOvd ? '#DC2626' : '#D97706'} />
                        )}
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.modalStockTitle,
                              {
                                color: isRet ? '#065F46' : isOvd ? '#991B1B' : '#92400E',
                              },
                            ]}
                          >
                            Status: {st}
                          </Text>
                          <Text
                            style={[
                              styles.modalStockSub,
                              {
                                color: isRet ? '#047857' : isOvd ? '#B91C1C' : '#B45309',
                              },
                            ]}
                          >
                            {parts.length > 0
                              ? parts.join(' • ')
                              : 'Issued to your student library account'}
                          </Text>
                        </View>
                      </View>
                    );
                  })()
                ) : (
                  <View
                    style={[
                      styles.modalStockCallout,
                      {
                        backgroundColor:
                          (selectedBook.available ?? 0) > 0 ? '#ECFDF5' : '#FEE2E2',
                        borderColor:
                          (selectedBook.available ?? 0) > 0 ? '#A7F3D0' : '#FECACA',
                      },
                    ]}
                  >
                    {(selectedBook.available ?? 0) > 0 ? (
                      <CheckCircle2 size={18} color="#059669" />
                    ) : (
                      <AlertCircle size={18} color="#DC2626" />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.modalStockTitle,
                          {
                            color: (selectedBook.available ?? 0) > 0 ? '#065F46' : '#991B1B',
                          },
                        ]}
                      >
                        {(selectedBook.available ?? 0) > 0
                          ? `${selectedBook.available} of ${selectedBook.total || selectedBook.available} Copies Available`
                          : 'Currently Checked Out (0 Available)'}
                      </Text>
                      <Text
                        style={[
                          styles.modalStockSub,
                          {
                            color: (selectedBook.available ?? 0) > 0 ? '#047857' : '#B91C1C',
                          },
                        ]}
                      >
                        {(selectedBook.available ?? 0) > 0
                          ? 'Ready for issue at the Central Library Circulation Desk'
                          : 'Please check back or request a reservation from the librarian.'}
                      </Text>
                    </View>
                  </View>
                )}

                {/* Details Grid */}
                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Shelf Location</Text>
                    <View style={styles.detailItemValRow}>
                      <MapPin size={12} color="#0052CC" />
                      <Text style={styles.detailItemVal} numberOfLines={1}>
                        {selectedBook.shelf || 'Stack Row A'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Accession No.</Text>
                    <View style={styles.detailItemValRow}>
                      <Barcode size={12} color="#0052CC" />
                      <Text style={styles.detailItemVal} numberOfLines={1}>
                        {selectedBook.accession || 'ACC-N/A'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Publisher</Text>
                    <View style={styles.detailItemValRow}>
                      <Building2 size={12} color="#0052CC" />
                      <Text style={styles.detailItemVal} numberOfLines={1}>
                        {selectedBook.publisher || 'Standard Edition'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Edition</Text>
                    <Text style={styles.detailItemVal} numberOfLines={1}>
                      {selectedBook.edition || 'Latest Edition'}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.modalDoneBtn}
                  onPress={() => setSelectedBook(null)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalDoneBtnText}>Done</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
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
    backgroundColor: '#FEF3C7',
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

  // 1. HERO BANNER CARD
  heroCard: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#0047BA',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
    position: 'relative',
    minHeight: 185,
  },
  heroBgImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 580,
    height: '100%',
  },
  heroCardContent: {
    padding: 16,
    paddingTop: 18,
    paddingBottom: 16,
    justifyContent: 'space-between',
    minHeight: 185,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroTextContainer: {
    maxWidth: '65%',
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 17,
    marginTop: 4,
  },

  // Integrated Search Bar inside hero card
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
    marginTop: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
    paddingVertical: 8,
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
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionRowLast: {
    borderBottomWidth: 0,
  },
  suggestionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 18,
  },
  suggestionSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 15,
  },
  suggestionMatchMeta: {
    fontSize: 10.5,
    color: '#475569',
    marginTop: 2,
    fontWeight: '500',
  },
  searchHighlight: {
    backgroundColor: '#FEF08A',
    color: '#0F172A',
    fontWeight: '800',
  },
  suggestionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginLeft: 8,
    marginTop: 1,
  },
  suggestionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  suggestionEmptyRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  suggestionEmptyText: {
    fontSize: 12,
    color: '#64748B',
  },

  // 2. METRICS ROW
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricCardBlue: {
    backgroundColor: '#EFF6FF',
  },
  metricCardGreen: {
    backgroundColor: '#F0FDF4',
  },
  metricCardOrange: {
    backgroundColor: '#FFF7ED',
  },
  metricIconWrap: {
    marginBottom: 6,
  },
  metricNumber: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  metricLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },

  // 3. CATEGORIES SECTION
  categoriesSection: {
    gap: 10,
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  viewAllBtn: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0052CC',
  },
  categoryTilesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  categoryTile: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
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
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  categoryTileLabelSelected: {
    color: '#0047BA',
  },

  // Filter Reset Row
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
    color: '#0052CC',
  },

  // 4. RECENT BOOKS SECTION
  recentBooksSection: {
    gap: 10,
    marginTop: 2,
  },
  booksList: {
    gap: 10,
  },
  bookCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 1,
  },
  bookIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookIconBoxBlue: {
    backgroundColor: '#EFF6FF',
  },
  bookIconBoxPurple: {
    backgroundColor: '#F3E8FF',
  },
  bookInfoCol: {
    flex: 1,
    marginHorizontal: 12,
  },
  bookTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 18,
  },
  bookAuthor: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  authorName: {
    color: '#475569',
    fontWeight: '600',
  },
  historyDateText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 3,
    fontWeight: '500',
  },
  copiesPill: {
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  copiesPillGreen: {
    backgroundColor: '#DCFCE7',
  },
  copiesPillAmber: {
    backgroundColor: '#FEF3C7',
  },
  copiesPillRed: {
    backgroundColor: '#FEE2E2',
  },
  copiesPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  copiesPillTextGreen: {
    color: '#16A34A',
  },
  copiesPillTextAmber: {
    color: '#B45309',
  },
  copiesPillTextRed: {
    color: '#DC2626',
  },

  // Empty State
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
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
    fontSize: 11.5,
    fontWeight: '700',
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    maxHeight: '80%',
    position: 'relative',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalCloseIconBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    zIndex: 10,
  },
  categoryModalList: {
    gap: 8,
  },
  categoryModalItem: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    color: '#FFFFFF',
    fontWeight: '700',
  },

  modalBookHeader: {
    paddingRight: 32,
    marginBottom: 12,
  },
  modalCategoryBadge: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  modalCategoryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0052CC',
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
    color: '#1E293B',
  },
  modalStockCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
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
    marginBottom: 16,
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
});
