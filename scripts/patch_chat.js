const fs = require('fs');
const file = './src/pages/ChatPage.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace('export const ChatPage = () => {', 'export const ChatPage = ({ isWidget = false }: { isWidget?: boolean }) => {');

// Fix currentChannelId to support isWidget
content = content.replace(
  "const currentChannelId = searchParams.get('channel') || '';",
  "const [widgetChannelId, setWidgetChannelId] = React.useState<string>('');\n  const currentChannelId = isWidget ? widgetChannelId : (searchParams.get('channel') || '');\n\n  const setChannel = (id: string, opts?: any) => {\n    if (isWidget) {\n      setWidgetChannelId(id);\n    } else {\n      setSearchParams({ channel: id }, opts);\n    }\n  };"
);

// Replace setSearchParams({ channel: xxx })
content = content.replace(/setSearchParams\(\{ channel: ([^}]+) \}(?:,([^)]+))?\)/g, (match, p1, p2) => {
  return p2 ? `setChannel(${p1}, ${p2})` : `setChannel(${p1})`;
});

// Update main layout wrapper
content = content.replace(
  '<div className="flex h-[calc(100vh-64px)] overflow-hidden bg-slate-50 dark:bg-slate-950 relative">',
  '<div className={`flex overflow-hidden bg-slate-50 dark:bg-slate-950 relative ${isWidget ? \'h-full w-full\' : \'h-[calc(100vh-64px)]\'}`}>'
);

// Update sidebar classes to hide completely on widget when channel selected
content = content.replace(
  '        absolute md:relative z-50 md:z-10 h-full w-80 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transform transition-transform duration-300 ease-out',
  '        absolute md:relative z-50 md:z-10 h-full w-80 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transform transition-transform duration-300 ease-out ${isWidget && currentChannelId ? \'hidden\' : \'\'}'
);
content = content.replace(
  "        ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}",
  "        ${isMobileSidebarOpen || (isWidget && !currentChannelId) ? 'translate-x-0 w-full md:w-full border-r-0' : '-translate-x-full md:translate-x-0'}"
);

// Update main chat area to hide when no channel is selected on widget
content = content.replace(
  '      <main className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-900">',
  '      <main className={`flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-900 ${isWidget && !currentChannelId ? \'hidden\' : \'\'}`}>'
);

// Replace mobile sidebar toggle with Back button when isWidget
const backButton = `{isWidget ? (
            <button onClick={() => setChannel('')} className="p-2 mr-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0 flex items-center">
              <CornerUpLeft size={20} className="mr-1" />
            </button>
          ) : (
            <button 
              onClick={() => setIsMobileSidebarOpen(true)} 
              className="md:hidden p-2 mr-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0"
            >
              <Menu size={20} />
            </button>
          )}`;

content = content.replace(
  /<button\s+onClick=\{\(\) => setIsMobileSidebarOpen\(true\)\}\s+className="md:hidden p-2 mr-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0"\s*>\s*<Menu size=\{20\} \/>\s*<\/button>/g,
  backButton
);

fs.writeFileSync(file, content);
console.log('Patch complete.');
