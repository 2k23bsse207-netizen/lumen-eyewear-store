export default function StorefrontLoading() {
  return (
    <div className="bg-white max-w-[1400px] mx-auto px-4 lg:px-8 py-8 space-y-8 animate-pulse">
      <div className="h-[340px] sm:h-[420px] rounded-2xl bg-[#F2F9FA]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="h-64 rounded-2xl bg-gray-100" />
        <div className="h-64 rounded-2xl bg-gray-100" />
        <div className="h-64 rounded-2xl bg-gray-100" />
        <div className="h-64 rounded-2xl bg-gray-100" />
      </div>
    </div>
  );
}
