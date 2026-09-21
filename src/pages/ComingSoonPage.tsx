import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';

export function ComingSoonPage({ forceSnoop }: { forceSnoop?: boolean }) {
  const [searchParams] = useSearchParams();
  const isSnooping = forceSnoop || searchParams.get('snoop') === 'true';

  React.useEffect(() => {
    document.title = 'Coming Soon | Elora EdTech';
    return () => {
      document.title = 'Elora EdTech | Intelligent Educational Platform';
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col font-sans selection:bg-[#68507B]/20">
      {/* Top Half: Geometric Playground */}
      <div className="relative w-full h-[55vh] bg-[#F8F9FA] overflow-hidden border-b border-gray-200">
        {/* Soft Grid Background */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:32px_32px]"></div>

        {/* Floating Elora-style Elements */}
        <div className="absolute top-1/4 left-[15%] w-40 h-40 bg-white rounded-3xl shadow-[0_20px_60px_-15px_rgba(104,80,123,0.15)] -rotate-6 border border-gray-100 flex items-center justify-center animate-[bounce_8s_infinite_alternate]">
          <div className="w-16 h-16 rounded-2xl bg-[#F5EEFF] border border-[#68507B]/10" />
        </div>

        <div className="absolute top-[40%] right-[20%] w-32 h-32 bg-white rounded-full shadow-[0_20px_60px_-15px_rgba(13,148,136,0.15)] rotate-12 border border-gray-100 flex items-center justify-center animate-[bounce_10s_infinite_alternate-reverse]">
          <div className="w-10 h-10 rounded-full bg-teal-50 border border-teal-600/10" />
        </div>

        <div className="absolute top-[15%] right-[40%] w-24 h-24 bg-white/60 backdrop-blur-md rounded-2xl shadow-sm rotate-45 border border-white flex items-center justify-center">
          <div className="w-6 h-6 bg-gray-100 rounded-md" />
        </div>

        {/* Central badge */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="px-5 py-2 bg-white/80 backdrop-blur-sm border border-gray-200 rounded-full shadow-sm">
            <span className="text-sm font-semibold text-gray-400 tracking-[0.2em] uppercase">COMING SOON</span>
          </div>
        </div>
      </div>

      {/* Bottom Half: Massive Typography */}
      <div className="flex-1 flex flex-col md:flex-row items-start md:items-end justify-between p-8 md:p-16 lg:p-24 max-w-[1600px] mx-auto w-full gap-12">
        <h1 className="text-[5.5rem] md:text-[8rem] lg:text-[10rem] font-bold tracking-tighter text-[#2B1B38] leading-[0.85]">
          COMING<br />SOON!
        </h1>

        <div className="flex flex-col items-start md:items-end text-left md:text-right gap-6 mb-4">
          <p className="text-xl md:text-2xl text-gray-500 font-medium max-w-sm">
            {isSnooping 
              ? "Nice try. What are you trying to do, infiltrate an account? You need to log in first, super spy." 
              : "Our developers (and a few highly caffeinated hamsters) are still putting the finishing touches on this demo. Hold tight and check back soon!"}
          </p>
          <Link
            className="px-8 py-4 bg-white border border-gray-200 text-[#2B1B38] rounded-2xl font-medium shadow-sm hover:shadow-md hover:border-[#68507B]/30 hover:text-[#68507B] transition-all duration-300"
            to="/"
          >
            Return to Homescreen
          </Link>
        </div>
      </div>
    </div>
  );
}
