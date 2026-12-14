export default function CollectionLoading() {
  return (
    <div className="bg-white max-w-[1400px] mx-auto px-4 lg:px-8 py-8 space-y-6 animate-pulse">
      <div className="space-y-3">
        <div className="h-3.5 w-32 rounded bg-gray-100" />
        <div className="h-8 w-64 rounded bg-gray-100" />
        <div className="h-4 w-96 max-w-full rounded bg-gray-100" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 pt-2">
        <div className="h-72 rounded-2xl bg-[#F6F9FA]" />
        <div className="h-72 rounded-2xl bg-[#F6F9FA]" />
        <div className="h-72 rounded-2xl bg-[#F6F9FA]" />
        <div className="h-72 rounded-2xl bg-[#F6F9FA]" />
      </div>
    </div>
  );
}
