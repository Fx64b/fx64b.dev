import { Tool } from '../types/tool'

const toolsData: Tool[] = [
    {
        slug: 'byte-converter',
        title: 'Byte Converter',
        description:
            'Convert between different byte units (KB, MB, GB, TB, etc.)',
        category: 'conversion',
        tags: ['bytes', 'memory', 'storage', 'data'],
        popular: true,
    },
    {
        slug: 'text-case-converter',
        title: 'Text Case Converter',
        description:
            'Convert text between different cases (lowercase, uppercase, title case, etc.)',
        category: 'formatting',
        tags: ['text', 'case', 'capitalization'],
    },
    {
        slug: 'color-converter',
        title: 'Color Converter',
        description: 'Convert between different color formats (HEX, RGB, HSL)',
        category: 'conversion',
        tags: ['colors', 'design', 'hex', 'rgb'],
    },
    {
        slug: 'hour-decimal-converter',
        title: 'Hour to Decimal Converter',
        description: 'Convert hours and minutes to decimal time format',
        category: 'conversion',
        tags: ['time', 'decimal', 'hours', 'minutes'],
    },
    {
        slug: 'character-word-counter',
        title: 'Character & Word Counter',
        description:
            'Count characters, words, sentences and calculate reading time',
        category: 'utilities',
        tags: ['text', 'count', 'words', 'characters', 'content'],
        popular: true,
    },
    {
        slug: 'document-scanner',
        title: 'Document Scanner',
        description:
            'Photograph printed pages and turn them into a clean, straightened PDF',
        category: 'utilities',
        tags: ['pdf', 'scan', 'camera', 'document', 'image'],
    },
    {
        slug: 'card-sheet-designer',
        title: 'Card Sheet Designer',
        description:
            'Design business-card-sized cards with photos and text, ready to print on an A4 sheet',
        category: 'generators',
        tags: [
            'print',
            'cards',
            'a4',
            'business card',
            'christmas',
            'bible verse',
        ],
        wide: true,
    },
    {
        slug: 'thornwick',
        title: 'Thornwick',
        description:
            'A small castle and village builder: grow a village, hold your keep against raids and take the keeps of rival lords',
        category: 'games',
        tags: ['game', 'strategy', 'castle', 'city builder', 'medieval'],
        wide: true,
    },
    {
        slug: 'fairway',
        title: 'Fairway',
        description:
            'A calm daily golf game: one new full-size hole a day, played in first person with realistic ball flight, wind and greens',
        category: 'games',
        tags: ['game', 'golf', 'daily', 'sports', '3d'],
        wide: true,
    },
    {
        slug: 'last-call',
        title: 'Last Call',
        description:
            'A mobile-first roguelike speakeasy barkeeper game: pour to exact ratios, read guests with quick banter, build Room Vibe and upgrade your bar between shifts',
        category: 'games',
        tags: ['game', 'barkeeper', 'roguelike', 'daily', 'mobile', 'arcade'],
        wide: true,
    },
]

export default toolsData

export function getAllTools(): Tool[] {
    return toolsData
}

export function getToolBySlug(slug: string): Tool | undefined {
    return toolsData.find((tool) => tool.slug === slug)
}

export function getToolsByCategory(category: Tool['category']): Tool[] {
    return toolsData.filter((tool) => tool.category === category)
}

export function getPopularTools(): Tool[] {
    return toolsData.filter((tool) => tool.popular)
}

export function searchTools(query: string): Tool[] {
    const lowerQuery = query.toLowerCase()
    return toolsData.filter(
        (tool) =>
            tool.title.toLowerCase().includes(lowerQuery) ||
            tool.description.toLowerCase().includes(lowerQuery) ||
            tool.tags.some((tag) => tag.toLowerCase().includes(lowerQuery))
    )
}
