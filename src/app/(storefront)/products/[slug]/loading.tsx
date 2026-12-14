export default function ProductDetailLoading() {
  return (
    <div className="bg-white max-w-[1400px] mx-auto px-4 lg:px-8 py-12 sm:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
        <div className="lg:col-span-7 h-[420px] rounded-2xl bg-[#F6F9FA]" />
        <div className="lg:col-span-5 space-y-4">
          <div className="h-4 w-28 rounded bg-gray-100" />
          <div className="h-8 w-56 rounded bg-gray-100" />
          <div className="h-6 w-24 rounded bg-gray-100" />
          <div className="h-32 w-full rounded-xl bg-gray-100 mt-4" />
        </div>
      </div>
    </div>
  );
}
