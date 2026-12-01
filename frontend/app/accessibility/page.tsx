import Link from "next/link";

export default function AccessibilityPage() {
  return (
    <main className="min-h-screen bg-[#F7F9F5] px-4 sm:px-6 md:px-14 py-12">
      <div className="max-w-3xl mx-auto space-y-4">
        <Link href="/" className="text-sm text-[#15803d] hover:underline">Back to home</Link>
        <h1 className="text-2xl font-extrabold text-slate-900">Accessibility Statement</h1>
        <p className="text-sm text-slate-700">
          This website aims to conform to WCAG 2.1 level AA. If you face any difficulty using it, please contact us
          and we will provide the information in an alternate format.
        </p>
        <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
          <li>Keyboard navigation is supported on all interactive elements.</li>
          <li>Text can be resized up to 200 percent without loss of content.</li>
          <li>Colour is not the only means of conveying information.</li>
        </ul>
      </div>
    </main>
  );
}