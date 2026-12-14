import { lazy, Suspense, useRef } from 'react';
import { Download, Eye } from 'lucide-react';

const MarkdownRenderer = lazy(() => import('react-markdown'));

interface PreviewProps {
  content: string;
  className?: string;
}

export const Preview = ({
  content,
  className = '',
}: PreviewProps) => {
  const previewRef = useRef<HTMLDivElement>(null);

  const handleDownloadPDF = async () => {
    if (!previewRef.current) return;

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);

    const element = previewRef.current;
    const canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: '#ffffff',
      height: element.scrollHeight,
      windowHeight: Math.max(window.innerHeight, element.scrollHeight),
      onclone: (clonedDocument) => {
        const clonedElement = clonedDocument.querySelector('[data-pdf-export]');
        if (clonedElement) {
          const existingStyle = clonedElement.getAttribute('style') || '';
          clonedElement.setAttribute(
            'style',
            `${existingStyle};height:auto;max-height:none;overflow:visible`
          );
          Object.assign(clonedElement, { scrollTop: 0 });
        }
      },
    });

    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const pageHeight = Math.floor((canvas.width * pdfHeight) / pdfWidth);
    const pageCanvas = document.createElement('canvas');
    const pageContext = pageCanvas.getContext('2d');

    if (!pageContext || pageHeight < 1) {
      throw new Error('Could not paginate the document for PDF export');
    }

    pageCanvas.width = canvas.width;
    for (let offset = 0; offset < canvas.height; offset += pageHeight) {
      const currentPageHeight = Math.min(pageHeight, canvas.height - offset);
      pageCanvas.height = currentPageHeight;
      pageContext.drawImage(
        canvas,
        0,
        offset,
        canvas.width,
        currentPageHeight,
        0,
        0,
        canvas.width,
        currentPageHeight
      );

      if (offset > 0) pdf.addPage();
      const pageImage = pageCanvas.toDataURL('image/png');
      pdf.addImage(
        pageImage,
        'PNG',
        0,
        0,
        pdfWidth,
        (currentPageHeight * pdfWidth) / canvas.width
      );
    }

    pdf.save('document.pdf');
  };

  return (
    <div className={`h-full flex flex-col bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden ${className}`}>
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
        <div className="flex items-center space-x-2">
          <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
          <h2 className="text-sm font-medium text-gray-700">Preview</h2>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={handleDownloadPDF}
            className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 hover:text-gray-900 rounded-lg transition-all duration-200 shadow-sm hover:shadow-md"
            title="Download as PDF"
          >
            <Download size={14} />
            <span>PDF</span>
          </button>
          <div className="flex space-x-1">
            <div className="w-3 h-3 bg-red-400 rounded-full"></div>
            <div className="w-3 h-3 bg-yellow-400 rounded-full"></div>
            <div className="w-3 h-3 bg-green-400 rounded-full"></div>
          </div>
        </div>
      </div>
      <div className="flex-1 relative bg-white">
        <div 
          ref={previewRef} 
          data-pdf-export
          className="prose prose-sm max-w-none p-6 h-full overflow-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100"
          style={{
            fontFamily: '"Inter", "Segoe UI", "Roboto", sans-serif',
            lineHeight: '1.6',
          }}
        >
          <div className="prose-headings:text-gray-900 prose-p:text-gray-700 prose-a:text-blue-600 prose-strong:text-gray-900 prose-code:text-purple-600 prose-code:bg-purple-50 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-pre:bg-gray-900 prose-pre:text-gray-100 prose-blockquote:border-l-blue-500 prose-blockquote:bg-blue-50 prose-blockquote:text-gray-700">
            <Suspense fallback={<div className="text-gray-400">Rendering preview...</div>}>
              <MarkdownRenderer>{content || '# Welcome to BlogSpace\n\nStart typing in the editor to see your content rendered here!'}</MarkdownRenderer>
            </Suspense>
          </div>
        </div>
        <div className="absolute bottom-4 right-4 flex items-center space-x-2">
          <div className="text-xs text-gray-500 bg-white px-2 py-1 rounded shadow-sm border border-gray-200">
            <Eye size={12} className="inline mr-1" />
            Live Preview
          </div>
        </div>
      </div>
    </div>
  );
};
