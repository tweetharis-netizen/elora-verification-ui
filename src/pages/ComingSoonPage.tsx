import React from 'react';
import { Link } from 'react-router-dom';

export function ComingSoonPage() {
  React.useEffect(() => {
    document.title = 'Explore Elora | Elora EdTech';
    return () => {
      document.title = 'Elora EdTech | Intelligent Educational Platform';
    };
  }, []);

  return (
    <main className="min-h-screen bg-[#FAFAFA] flex flex-col font-sans selection:bg-[#68507B]/20">
      <section className="relative min-h-[42vh] bg-[#F8F9FA] overflow-hidden border-b border-gray-200 flex items-center">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:32px_32px]" aria-hidden="true" />
        <div className="absolute top-1/4 left-[12%] w-32 h-32 md:w-40 md:h-40 bg-white rounded-3xl shadow-[0_20px_60px_-15px_rgba(104,80,123,0.15)] -rotate-6 border border-gray-100" aria-hidden="true" />
        <div className="absolute top-[35%] right-[12%] w-24 h-24 md:w-32 md:h-32 bg-white rounded-full shadow-[0_20px_60px_-15px_rgba(13,148,136,0.15)] rotate-12 border border-gray-100" aria-hidden="true" />
        <div className="relative z-10 max-w-5xl mx-auto px-6 py-20 text-center">
          <span className="inline-flex px-4 py-2 bg-white/80 border border-gray-200 rounded-full text-xs font-semibold text-[#68507B] tracking-[0.18em] uppercase">
            Your learning space
          </span>
          <h1 className="mt-6 text-5xl md:text-7xl font-bold tracking-tight text-[#2B1B38] leading-tight">
            Explore Elora.
          </h1>
          <p className="mt-6 text-lg md:text-xl text-gray-600 max-w-2xl mx-auto leading-relaxed">
            You can try the student learning assistant now, explore role-specific demos, or create an account to start building your own learning space.
          </p>
        </div>
      </section>

      <section className="flex-1 max-w-6xl mx-auto w-full px-6 py-12 md:py-16">
        <div className="grid md:grid-cols-3 gap-5">
          <Link
            to="/demo/student"
            className="group rounded-2xl bg-white border border-gray-200 p-7 shadow-sm hover:shadow-md hover:border-[#68507B]/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#68507B]"
          >
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">For students</p>
            <h2 className="mt-3 text-2xl font-semibold text-[#2B1B38]">Learn step by step</h2>
            <p className="mt-3 text-sm text-gray-600 leading-relaxed">Ask about a topic, work through an explanation, and practise at your own pace.</p>
            <span className="mt-6 inline-flex font-semibold text-sm text-[#68507B] group-hover:underline">Try student demo →</span>
          </Link>
          <Link
            to="/demo/teacher"
            className="group rounded-2xl bg-white border border-gray-200 p-7 shadow-sm hover:shadow-md hover:border-[#68507B]/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#68507B]"
          >
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700">For teachers</p>
            <h2 className="mt-3 text-2xl font-semibold text-[#2B1B38]">Plan with purpose</h2>
            <p className="mt-3 text-sm text-gray-600 leading-relaxed">Preview how Elora can support lesson planning and classroom workflows.</p>
            <span className="mt-6 inline-flex font-semibold text-sm text-[#68507B] group-hover:underline">Try teacher demo →</span>
          </Link>
          <Link
            to="/demo/parent"
            className="group rounded-2xl bg-white border border-gray-200 p-7 shadow-sm hover:shadow-md hover:border-[#68507B]/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#68507B]"
          >
            <p className="text-xs font-bold uppercase tracking-widest text-rose-700">For parents</p>
            <h2 className="mt-3 text-2xl font-semibold text-[#2B1B38]">Support learning</h2>
            <p className="mt-3 text-sm text-gray-600 leading-relaxed">Preview a parent-focused space for understanding progress and next steps.</p>
            <span className="mt-6 inline-flex font-semibold text-sm text-[#68507B] group-hover:underline">Try parent demo →</span>
          </Link>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            to="/signup"
            className="inline-flex items-center justify-center px-7 py-3.5 bg-[#68507B] text-white rounded-xl font-semibold shadow-sm hover:bg-[#574168] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#68507B] focus-visible:ring-offset-2"
          >
            Create an account
          </Link>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-7 py-3.5 bg-white border border-gray-200 text-[#2B1B38] rounded-xl font-semibold hover:border-[#68507B]/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#68507B] focus-visible:ring-offset-2"
          >
            Return home
          </Link>
        </div>
        <p className="mt-8 text-center text-xs text-gray-500">
          Demo spaces are previews. Sign in to access account features and saved work.
        </p>
      </section>
    </main>
  );
}
