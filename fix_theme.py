import re
import sys

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # Define the theme mapping logic string to inject
    theme_code = """

// ── Theme Logic ───────────────────────────────────────────────────────────────

const getRoleFromUrl = (): 'teacher' | 'student' | 'parent' => {
    if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (path.includes('/teacher')) return 'teacher';
        if (path.includes('/parent')) return 'parent';
        if (path.includes('/student')) return 'student';
    }
    return 'student'; // Default
};

const getThemeClasses = (role: string) => {
    switch (role) {
        case 'teacher':
            return {
                bubbleUser: 'bg-teal-600 text-white rounded-br-sm',
                bubbleAssistant: 'bg-[#FDFCF8] border border-teal-100 text-teal-950 rounded-bl-sm',
                modalBorder: 'border-teal-200',
                modalTextHeader: 'text-teal-950',
                btnOutline: 'border-teal-200 text-teal-700 hover:bg-teal-50',
                btnSolid: 'bg-teal-600 text-white hover:bg-teal-700'
            };
        case 'parent':
            return {
                bubbleUser: 'bg-orange-600 text-white rounded-br-sm',
                bubbleAssistant: 'bg-[#FDFCF8] border border-orange-100 text-orange-950 rounded-bl-sm',
                modalBorder: 'border-orange-200',
                modalTextHeader: 'text-orange-950',
                btnOutline: 'border-orange-200 text-orange-700 hover:bg-orange-50',
                btnSolid: 'bg-orange-600 text-white hover:bg-orange-700'
            };
        case 'student':
        default:
            return {
                bubbleUser: 'bg-purple-600 text-white rounded-br-sm',
                bubbleAssistant: 'bg-[#FDFCF8] border border-purple-100 text-purple-950 rounded-bl-sm',
                modalBorder: 'border-purple-200',
                modalTextHeader: 'text-purple-950',
                btnOutline: 'border-purple-200 text-purple-700 hover:bg-purple-50',
                btnSolid: 'bg-purple-600 text-white hover:bg-purple-700'
            };
    }
};
"""

    # Inject theme logic above MessageBubble
    content = content.replace("// ── Message bubble ────────────────────────────────────────────────────────────", theme_code + "\n// ── Message bubble ────────────────────────────────────────────────────────────")

    # Update MessageBubble props and render
    bubble_old = """const MessageBubble: React.FC<{ msg: Message }> = ({ msg }) => {
    const isUser = msg.role === 'user';
    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
        >
            <div
                className={`max-w-[72%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                        ? 'bg-purple-600 text-white rounded-br-sm'
                        : 'bg-[#FDFCF8] border border-purple-100 text-purple-950 rounded-bl-sm'
                }`}
            >
                {msg.content}
            </div>
        </motion.div>
    );
};"""

    bubble_new = """const MessageBubble: React.FC<{ msg: Message; theme: any }> = ({ msg, theme }) => {
    const isUser = msg.role === 'user';
    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
        >
            <div
                className={`max-w-[72%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser ? theme.bubbleUser : theme.bubbleAssistant
                }`}
            >
                {msg.content}
            </div>
        </motion.div>
    );
};"""
    content = content.replace(bubble_old, bubble_new)

    # In the main component, declare theme
    content = content.replace("    const inputRef = useRef<HTMLInputElement>(null);", "    const inputRef = useRef<HTMLInputElement>(null);\n    const activeRole = getRoleFromUrl();\n    const theme = getThemeClasses(activeRole);")

    # Update message rendering
    content = content.replace("<MessageBubble key={msg.id} msg={msg} />", "<MessageBubble key={msg.id} msg={msg} theme={theme} />")

    # Update modal rendering
    content = content.replace("border border-purple-200 p-6", "border ${theme.modalBorder} p-6")
    content = content.replace('className="bg-white/90 backdrop-blur-md rounded-2xl shadow-xl border ${theme.modalBorder} p-6 text-center flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-500"', 'className={`bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border ${theme.modalBorder} p-6 text-center flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-500`}')
    content = content.replace("bg-white/90", "bg-white/95") # Ensure bg-white/95 is used!

    content = content.replace("text-purple-950", "${theme.modalTextHeader}")
    content = content.replace('className="text-xl font-serif ${theme.modalTextHeader} mb-2"', 'className={`text-xl font-serif ${theme.modalTextHeader} mb-2`}')

    content = content.replace("border border-purple-200 text-purple-700 font-medium hover:bg-purple-50", "border ${theme.btnOutline} font-medium")
    content = content.replace('className="px-6 py-2 rounded-full border ${theme.btnOutline} font-medium transition-colors"', 'className={`px-6 py-2 rounded-full border ${theme.btnOutline} font-medium transition-colors`}')

    content = content.replace("bg-purple-600 text-white font-medium hover:bg-purple-700", "${theme.btnSolid} font-medium")
    content = content.replace('className="px-6 py-2 rounded-full ${theme.btnSolid} font-medium transition-colors"', 'className={`px-6 py-2 rounded-full ${theme.btnSolid} font-medium transition-colors`}')

    with open(filepath, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f"Updated {filepath}")

process_file('src/pages/AuthGateDemoPage.tsx')
process_file('src/pages/SandboxPage.tsx')
