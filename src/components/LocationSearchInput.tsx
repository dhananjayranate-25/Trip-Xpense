import React, { useEffect, useRef, useState } from 'react';
import { Clock, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  getRecentSearches,
  saveRecentSearch,
  searchLocations,
  type PlaceSuggestion,
} from '../services/locationSearch';
import { cacheSelectedPlace } from '../services/routePlanner';

interface LocationSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (place: PlaceSuggestion) => void;
  placeholder?: string;
  clearOnSelect?: boolean;
  compact?: boolean;
  rightAction?: React.ReactNode;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQ);
  if (idx !== -1) {
    return (
      <>
        {text.slice(0, idx)}
        <strong style={{ color: 'var(--royal)', fontWeight: 700 }}>
          {text.slice(idx, idx + q.length)}
        </strong>
        {text.slice(idx + q.length)}
      </>
    );
  }
  const tokens = lowerQ.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return text;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, i) =>
    tokens.some((t) => part.toLowerCase() === t) ? (
      <strong key={i} style={{ color: 'var(--royal)', fontWeight: 700 }}>
        {part}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export const LocationSearchInput: React.FC<LocationSearchInputProps> = ({
  value,
  onChange,
  onSelect,
  placeholder = 'Search city, temple, station, hotel...',
  clearOnSelect = false,
  compact = false,
  rightAction,
}) => {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [recentList, setRecentList] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const q = value.trim();
    if (q.length < 2) {
      abortRef.current?.abort();
      setSuggestions([]);
      setLoading(false);
      setError(null);
      setActiveIndex(-1);
      return;
    }

    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      void searchLocations(q, { signal: controller.signal })
        .then((res) => {
          setSuggestions(res);
          setActiveIndex(-1);
          setOpen(true);
        })
        .catch((err: Error) => {
          if (err.name === 'AbortError') return;
          setError(err.message || 'Search failed');
          setSuggestions([]);
        })
        .finally(() => {
          if (abortRef.current === controller) {
            setLoading(false);
          }
        });
    }, 400);

    return () => {
      clearTimeout(timer);
    };
  }, [value]);

  const handleSelect = (place: PlaceSuggestion) => {
    cacheSelectedPlace(place);
    saveRecentSearch(place);
    skipNextFetchRef.current = true;
    onChange(clearOnSelect ? '' : place.label);
    setSuggestions([]);
    setOpen(false);
    setActiveIndex(-1);
    onSelect(place);
  };

  const showingRecent = value.trim().length < 2 && recentList.length > 0;
  const displayItems = showingRecent ? recentList : suggestions;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (displayItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % displayItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (displayItems.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? displayItems.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && activeIndex >= 0 && displayItems[activeIndex]) {
      e.preventDefault();
      handleSelect(displayItems[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 10,
              top: compact ? '50%' : 'calc(50% - 4px)',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="field"
            value={value}
            onFocus={() => {
              setRecentList(getRecentSearches());
              setOpen(true);
            }}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            style={{
              paddingLeft: 30,
              paddingRight: value ? 30 : 10,
              marginBottom: compact ? 0 : 8,
              height: compact ? 36 : undefined,
              fontSize: compact ? 12 : undefined,
            }}
          />
          {value && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                onChange('');
                setSuggestions([]);
                setError(null);
                setRecentList(getRecentSearches());
              }}
              style={{
                position: 'absolute',
                right: 8,
                top: compact ? '50%' : 'calc(50% - 4px)',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                padding: 2,
                cursor: 'pointer',
                color: 'var(--text-muted)',
                display: 'inline-flex',
              }}
            >
              <X size={14} />
            </button>
          )}

          {open && (loading || error || displayItems.length > 0 || value.trim().length >= 2) && (
            <div
              role="listbox"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: compact ? 38 : 44,
                zIndex: 1200,
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                boxShadow: '0 10px 28px rgba(0,0,0,0.18)',
                maxHeight: 280,
                overflowY: 'auto',
                padding: 4,
              }}
            >
          {loading && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 10px',
                fontSize: 12,
                color: 'var(--text-muted)',
              }}
            >
              <Loader2 size={13} className="spin" /> Searching places...
            </div>
          )}

          {!loading && error && (
            <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--error)' }}>
              {error}
            </div>
          )}

          {!loading && !error && showingRecent && (
            <div
              style={{
                padding: '4px 8px',
                fontSize: 10,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
              }}
            >
              Recent Searches
            </div>
          )}

          {!loading &&
            !error &&
            displayItems.map((sg, idx) => {
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={`${sg.label}-${sg.lat}-${sg.lon}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(sg)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '7px 9px',
                    border: 'none',
                    borderRadius: 8,
                    textAlign: 'left',
                    cursor: 'pointer',
                    background: isHighlighted ? 'var(--surface-alt)' : 'transparent',
                    color: 'var(--text)',
                  }}
                >
                  {showingRecent ? (
                    <Clock size={14} style={{ marginTop: 2, flexShrink: 0, color: 'var(--text-muted)' }} />
                  ) : (
                    <MapPin size={14} style={{ marginTop: 2, flexShrink: 0, color: 'var(--royal)' }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {renderHighlightedText(sg.name || sg.label.split(',')[0], value)}
                      </span>
                      {sg.category && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'var(--surface-alt)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {sg.category}
                        </span>
                      )}
                    </div>
                    {sg.fullAddress && (
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {sg.fullAddress}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: 10,
                        color: 'var(--text-muted)',
                        opacity: 0.85,
                      }}
                    >
                      {sg.lat.toFixed(4)}, {sg.lon.toFixed(4)}
                    </div>
                  </div>
                </button>
              );
            })}

          {!loading &&
            !error &&
            !showingRecent &&
            value.trim().length >= 2 &&
            displayItems.length === 0 && (
              <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                No matching places found. Try adding city or state name.
              </div>
            )}
            </div>
          )}
        </div>
        {rightAction}
      </div>
    </div>
  );
};
