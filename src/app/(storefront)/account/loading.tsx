export default function AccountLoading() {
  return (
    <section className="bg-[#F8FAFB] border-t border-gray-200/80 py-8 sm:py-10 px-4 lg:px-8">
      <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
        <div className="lg:col-span-3 h-72 rounded-2xl border border-gray-200 bg-white" />
        <div className="lg:col-span-9 space-y-4">
          <div className="h-28 rounded-2xl border border-gray-200 bg-white" />
          <div className="h-56 rounded-2xl border border-gray-200 bg-white" />
        </div>
      </div>
    </section>
  );
}
