import axios from 'axios';
import * as cheerio from 'cheerio';

// Types for the response
export type QueryType = 'Person' | 'Concept' | 'Technology' | 'Process' | 'Event' | 'List' | 'Comparison' | 'General';

export interface ScholaraSection {
    title: string;
    content: string;
}

export interface ScholaraResponse {
    title: string;
    type: QueryType;
    summary: string; // Keep a short summary for fallback/metadata
    sections: ScholaraSection[];
    image?: {
        url: string;
        source: string;
        license: string;
    };
    sources: string[];
}

// APIs
const WIKI_API_BASE = "https://en.wikipedia.org/w/api.php";

// Simple In-Memory LRU Cache
const CACHE_SIZE = 50;
const queryCache = new Map<string, ScholaraResponse>();

/**
 * Main entry point for the Scholara Engine (Streaming Version).
 */
export async function* streamUserQuery(query: string): AsyncGenerator<any, void, unknown> {
    try {
        // 0. Initial Status
        yield { type: 'status', content: "Reading your query..." };

        // 1. Input Normalization
        const normalizedInput = normalizeInput(query);
        if (!normalizedInput || normalizedInput.length < 2) {
            yield { type: 'error', content: "Could not identify a clear academic topic from your query." };
            return;
        }

        // Check Cache
        if (queryCache.has(normalizedInput)) {
            console.log(`[Cache Hit] Serving result for: ${normalizedInput}`);
            const data = queryCache.get(normalizedInput)!;
            yield { type: 'meta', title: data.title, queryType: data.type };
            yield { type: 'section', title: 'Introduction', content: data.summary };
            for (const section of data.sections) {
                if (section.title !== 'Introduction') {
                    yield { type: 'section', title: section.title, content: section.content };
                }
            }
            if (data.image) yield { type: 'image', ...data.image };
            yield { type: 'sources', sources: data.sources };
            return;
        }

        // 2. Fuzzy Topic Resolution
        yield { type: 'status', content: "Searching Wikipedia for academic matches..." };
        console.log(`[Resolving Topic] Input: ${normalizedInput}`);
        const resolvedTopic = await resolveTopic(normalizedInput);
        if (!resolvedTopic) {
            yield { type: 'error', content: "Topic Resolution Failed: Could not find a matching topic." };
            return;
        }
        console.log(`[Resolved] "${normalizedInput}" -> "${resolvedTopic}"`);

        // ** YIELD META EARLY **
        // We don't know the exact type yet, but we can update it later. Default to 'Concept' for now.
        yield { type: 'meta', title: resolvedTopic, queryType: 'Concept' };

        // 3. Parallel Fetching: Summary (Fast) vs Full Content (Slow)
        yield { type: 'status', content: `Fetching content for "${resolvedTopic}"...` };
        const summaryPromise = fetchWikiSummary(resolvedTopic);
        const fullContentPromise = fetchWikiPage(resolvedTopic);
        const imagePromise = fetchImage(resolvedTopic);

        // A. Handle Summary
        const summaryText = await summaryPromise;
        if (summaryText) {
            yield { type: 'section', title: 'Introduction', content: summaryText };
        }

        // B. Handle Full Content
        const pageData = await fullContentPromise;
        let queryType: QueryType = 'Concept';
        const savedSections: ScholaraSection[] = [];

        if (pageData) {
            const $ = cheerio.load(pageData.html);
            queryType = detectQueryType($, pageData.categories);

            // Re-yield Meta with correct type
            yield { type: 'meta', title: resolvedTopic, queryType: queryType };

            const sections = extractSections($, queryType);

            for (const section of sections) {
                // Skip Introduction if we already showed it from summary, 
                // BUT the parsed HTML introduction might be richer. 
                // For speed, the summary text is better. 
                // Let's just yield the NON-intro sections.
                if (section.title !== 'Introduction') {
                    yield { type: 'section', title: section.title, content: section.content };
                    savedSections.push(section);
                }
            }

            // If summary failed but full parse worked, we might have missed the intro. 
            // In that case, add the parsed intro.
            if (!summaryText) {
                const intro = sections.find(s => s.title === 'Introduction');
                if (intro) {
                    yield { type: 'section', title: 'Introduction', content: intro.content };
                    // We'll handle this in the fullResult construction below
                }
            }
        } else {
            yield { type: 'debug', message: 'PageData is null (Fetch Failed)' };
        }

        // C. Handle Image
        const image = await imagePromise;
        if (image) {
            yield { type: 'image', ...image };
        }

        const sources = ["Wikipedia"];
        yield { type: 'sources', sources };

        // Cache Management
        let finalSummary = summaryText;
        if (!finalSummary && pageData) {
            const $ = cheerio.load(pageData.html);
            const sectionsFromFullParse = extractSections($, queryType);
            const introFromFullParse = sectionsFromFullParse.find(s => s.title === 'Introduction');
            if (introFromFullParse) {
                finalSummary = introFromFullParse.content;
            }
        }
        if (!finalSummary) {
            finalSummary = "No information available.";
        }

        const sectionsToCache = summaryText ? [{ title: 'Introduction', content: summaryText }, ...savedSections] : savedSections;
        if (!summaryText && finalSummary !== "No information available.") {
            // If summaryText was null but we got a summary from full parse, add it to sectionsToCache
            const introSection = sectionsToCache.find(s => s.title === 'Introduction');
            if (!introSection) { // Only add if not already present (e.g., from savedSections if it was the first one)
                sectionsToCache.unshift({ title: 'Introduction', content: finalSummary });
            }
        }


        const fullResult: ScholaraResponse = {
            title: resolvedTopic,
            type: queryType,
            summary: finalSummary,
            sections: sectionsToCache,
            image: image,
            sources: sources
        };

        if (queryCache.size >= CACHE_SIZE) {
            const firstKey = queryCache.keys().next().value;
            if (firstKey) queryCache.delete(firstKey);
        }
        queryCache.set(normalizedInput, fullResult);

    } catch (error) {
        console.error("Scholara Processing Error:", error);
        yield { type: 'error', content: "An internal error occurred while fetching information." };
    }
}

/**
 * Normalizes user input.
 */
function normalizeInput(query: string): string {
    return query.toLowerCase().trim().replace(/[?.,!]/g, '');
}

/**
 * Resolves input to a canonical topic.
 */
async function resolveTopic(input: string): Promise<string | null> {
    try {
        const params = {
            action: "query",
            format: "json",
            list: "search",
            srsearch: input,
            srlimit: 1,
            origin: "*"
        };
        const response = await axios.get(WIKI_API_BASE, {
            params,
            headers: { 'User-Agent': 'ScholaraAI/1.0 (mailto:vivek@example.com)' }
        });

        const data = response.data?.query;

        if (data?.search && data.search.length > 0) {
            return data.search[0].title;
        }
        if (data?.searchinfo?.suggestion) {
            return data.searchinfo.suggestion;
        }
    } catch (e) {
        console.warn("Topic Resolution Failed:", e);
    }
    return null;
}

/**
 * Fetches the summary text (Fast).
 */
async function fetchWikiSummary(title: string): Promise<string | null> {
    try {
        const params = {
            action: "query",
            format: "json",
            prop: "extracts",
            exintro: 1,
            explaintext: 1,
            titles: title,
            origin: "*",
            redirects: 1
        };
        const response = await axios.get(WIKI_API_BASE, {
            params,
            headers: { 'User-Agent': 'ScholaraAI/1.0 (mailto:vivek@example.com)' }
        });
        const pages = response.data?.query?.pages;
        if (pages) {
            const pageId = Object.keys(pages)[0];
            return pages[pageId]?.extract || null;
        }
    } catch (e) {
        console.warn("Summary Fetch Failed:", e);
    }
    return null;
}

/**
 * Fetches the full HTML of a page content.
 */
async function fetchWikiPage(title: string): Promise<{ html: string, categories: string[] } | null> {
    try {
        const params = {
            action: "parse",
            page: title,
            format: "json",
            prop: "text|categories",
            origin: "*",
            redirects: 1
        };
        const response = await axios.get(WIKI_API_BASE, {
            params,
            headers: { 'User-Agent': 'ScholaraAI/1.0 (mailto:vivek@example.com)' }
        });

        if (response.data?.parse?.text?.['*']) {
            const categories = response.data.parse.categories?.map((c: any) => c['*']) || [];
            return {
                html: response.data.parse.text['*'],
                categories
            };
        }
    } catch (e) {
        console.warn("Page Fetch Failed:", e);
    }
    return null;
}

/**
 * Detects the type of query based on Infobox and Categories.
 */
function detectQueryType($: any, categories: string[]): QueryType {
    // Check Infobox class
    const infobox = $('.infobox').attr('class') || "";
    const lowerInfobox = infobox.toLowerCase();

    if (lowerInfobox.includes('biography') || lowerInfobox.includes('person')) return 'Person';
    if (lowerInfobox.includes('language') || lowerInfobox.includes('software') || lowerInfobox.includes('framework')) return 'Technology';

    // Check Categories
    const catString = categories.join(' ').toLowerCase();

    if (catString.includes('births') || catString.includes('people')) return 'Person';
    if (catString.includes('software') || catString.includes('programming languages') || catString.includes('technology')) return 'Technology';
    if (catString.includes('events') || catString.includes('history') || catString.includes('wars')) return 'Event';
    if (catString.includes('processes') || catString.includes('phenomena')) return 'Process';

    // Heuristics for others
    if ($('table.wikitable').length > 0 && $('h2:contains("Comparison")').length > 0) return 'Comparison';
    if ($('ul').length > 10 && $('h2:contains("List")').length > 0) return 'List';

    return 'Concept'; // Default
}

/**
 * Extracts and filters sections based on the query type.
 */
function extractSections($: any, type: QueryType): ScholaraSection[] {
    const sections: ScholaraSection[] = [];

    // Always get the Introduction (Lead paragraph)
    let leadText = '';
    // Select paragraphs before the first heading, but exclude tables/infoboxes/styles
    $('div.mw-parser-output > p').each((i: number, el: any) => {
        // Stop if we hit a TOC or another section
        // Note: checking prev() is brittle if there are divs in between. 
        // Better: iterate children of mw-parser-output until first h2

        // Simple check: if this P matches, add it. 
        // Logic: Is it before the first H2?
        // Let's assume the previous logic worked for Intro.
        if ($(el).prev().is('h2')) return false;

        const text = $(el).text().replace(/\[\d+\]/g, '').trim();
        if (text.length > 50) {
            leadText += text + '\n\n';
        }
    });

    if (leadText) {
        sections.push({ title: 'Introduction', content: leadText.trim() });
    }

    // Mapping logic based on type
    let desiredHeaders: string[] = [];

    switch (type) {
        case 'Person':
            desiredHeaders = ['Life', 'Biography', 'Career', 'Works', 'Contributions', 'Legacy', 'Early life'];
            break;
        case 'Technology':
            desiredHeaders = ['Architecture', 'Features', 'Design', 'Overview', 'Uses', 'Components'];
            break;
        case 'Event':
            desiredHeaders = ['Background', 'History', 'Aftermath', 'Impact', 'Timeline'];
            break;
        case 'Process':
            desiredHeaders = ['Mechanism', 'Process', 'Steps', 'Function', 'Significance'];
            break;
        case 'Concept':
        default:
            desiredHeaders = ['Description', 'Definition', 'History', 'Characteristics', 'Types'];
            break;
    }

    $('h2, h3').each((i: number, el: any) => {
        const headerText = $(el).text().replace(/\[edit\]/g, '').trim();

        // Check if this header matches our desired sections
        const isMatch = desiredHeaders.some(h => headerText.toLowerCase().includes(h.toLowerCase()));

        if (isMatch) {
            let content = '';

            // Handle MediaWiki 1.35+ structure where headers are wrapped in div.mw-heading
            let $startNode = $(el);
            const parent = $startNode.parent();
            if (parent.is('div') && (parent.hasClass('mw-heading') || parent.attr('class')?.includes('mw-heading'))) {
                $startNode = parent;
            }

            // robustly get all following content until next header container or header
            const siblings = $startNode.nextUntil('h2, h3, div[class*="mw-heading"]');

            siblings.each((j: number, sibling: any) => {
                const $sib = $(sibling);
                const tag = $sib.prop('tagName').toLowerCase();

                // Skip utility elements that might clutter text
                if ($sib.hasClass('mw-editsection') || $sib.hasClass('hatnote') || $sib.hasClass('reference') || $sib.hasClass('thumb')) {
                    return;
                }

                if (tag === 'p') {
                    content += $sib.text().replace(/\[\d+\]/g, '').trim() + '\n\n';
                } else if (tag === 'ul' || tag === 'ol') {
                    $sib.find('li').each((k: number, li: any) => {
                        content += '• ' + $(li).text().replace(/\[\d+\]/g, '').trim() + '\n';
                    });
                    content += '\n';
                } else if (tag === 'blockquote') {
                    content += '> ' + $sib.text().replace(/\[\d+\]/g, '').trim() + '\n\n';
                }
            });

            if (content.length > 50) {
                sections.push({ title: headerText, content: content.trim() });
            }
        }
    });

    // Limit to top 4 relevant sections to avoid overwhelming
    return sections.slice(0, 4);
}

/**
 * Fetches image (existing logic).
 */
async function fetchImage(keywords: string): Promise<ScholaraResponse['image'] | undefined> {
    try {
        const params = {
            action: "query",
            format: "json",
            prop: "pageimages",
            piprop: "original",
            generator: "search",
            gsrsearch: keywords,
            gsrlimit: 1,
            origin: "*"
        };
        const response = await axios.get(WIKI_API_BASE, {
            params,
            headers: { 'User-Agent': 'ScholaraAI/1.0 (mailto:vivek@example.com)' }
        });
        const pages = response.data?.query?.pages;

        if (pages) {
            const pageId = Object.keys(pages)[0];
            const imageUrl = pages[pageId]?.original?.source;
            if (imageUrl) {
                return {
                    url: imageUrl,
                    source: "Commons",
                    license: "Public Domain"
                };
            }
        }
    } catch {
        return undefined;
    }
}
