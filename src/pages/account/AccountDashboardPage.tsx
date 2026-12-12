import {
  ArrowRight,
  Heart,
  MapPin,
  Package,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { getItemPreviewTint } from '../../lib/checkout';
import { CompletedOrder, DemoUser, SavedAddress } from '../../types/eyewear';
import { EyewearFrameSVG } from '../../components/ui/EyewearFrameSVG';
import { AccountTabId } from '../../components/account/AccountLayout';

interface AccountDashboardPageProps {
  user: DemoUser;
  orders: CompletedOrder[];
  addresses: SavedAddress[];
  wishlistCount: number;
  onNavigateTab: (tab: AccountTabId) => void;
  onViewOrderDetail: (orderNumber: string) => void;
  onContinueShopping: () => void;
}

export function AccountDashboardPage({
  user,
  orders,
  addresses,
  wishlistCount,
  onNavigateTab,
  onViewOrderDetail,
  onContinueShopping,
}: AccountDashboardPageProps) {
  const defaultAddress = addresses.find((a) => a.isDefault) || addresses[0] || null;
  const recentOrders = orders.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
            Welcome back, {user.firstName}!
          </h2>
          <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-xl">
            Manage your eyewear orders, saved shipping addresses, profile details, and favorite frames in one place.
          </p>
        </div>
        <button
          type="button"
          onClick={onContinueShopping}
          className="self-start sm:self-auto px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer whitespace-nowrap"
        >
          Shop New Frames
        </button>
      </section>

      {/* Quick Links Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="rounded-2xl border border-gray-200 bg-white p-5 text-left hover:border-[#054A50] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <Package className="w-5 h-5 text-[#054A50]" />
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-[#054A50] transition-colors" />
          </div>
          <p className="font-display font-extrabold text-2xl text-gray-950 mt-3 tabular-nums">
            {orders.length}
          </p>
          <p className="text-xs font-semibold text-gray-700 mt-0.5">Order History</p>
          <p className="text-[11px] text-gray-500 mt-1">View status &amp; lens specs</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('profile')}
          className="rounded-2xl border border-gray-200 bg-white p-5 text-left hover:border-[#054A50] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <UserIcon className="w-5 h-5 text-[#054A50]" />
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-[#054A50] transition-colors" />
          </div>
          <p className="font-display font-extrabold text-lg text-gray-950 mt-3 truncate">
            {user.firstName} {user.lastName}
          </p>
          <p className="text-xs font-semibold text-gray-700 mt-0.5">Customer Profile</p>
          <p className="text-[11px] text-gray-500 mt-1">Edit contact &amp; PD note</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('addresses')}
          className="rounded-2xl border border-gray-200 bg-white p-5 text-left hover:border-[#054A50] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <MapPin className="w-5 h-5 text-[#054A50]" />
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-[#054A50] transition-colors" />
          </div>
          <p className="font-display font-extrabold text-2xl text-gray-950 mt-3 tabular-nums">
            {addresses.length}
          </p>
          <p className="text-xs font-semibold text-gray-700 mt-0.5">Saved Addresses</p>
          <p className="text-[11px] text-gray-500 mt-1">Manage shipping locations</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('wishlist')}
          className="rounded-2xl border border-gray-200 bg-white p-5 text-left hover:border-[#054A50] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <Heart className="w-5 h-5 text-rose-600" />
            <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-[#054A50] transition-colors" />
          </div>
          <p className="font-display font-extrabold text-2xl text-gray-950 mt-3 tabular-nums">
            {wishlistCount}
          </p>
          <p className="text-xs font-semibold text-gray-700 mt-0.5">Saved Wishlist</p>
          <p className="text-[11px] text-gray-500 mt-1">Add saved frames to bag</p>
        </button>
      </section>

      {/* Profile & Default Address Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="font-display font-extrabold text-base text-gray-950">
              Profile Summary
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('profile')}
              className="text-xs font-bold text-[#054A50] hover:underline cursor-pointer"
            >
              Edit Profile
            </button>
          </div>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Full Name</dt>
              <dd className="font-semibold text-gray-950">
                {user.firstName} {user.lastName}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Email</dt>
              <dd className="font-semibold text-gray-950 truncate">{user.email}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Phone</dt>
              <dd className="font-semibold text-gray-950">
                {user.phone || 'Not provided'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Preferred PD</dt>
              <dd className="font-semibold text-gray-950">
                {user.preferredPd || 'Not saved'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="font-display font-extrabold text-base text-gray-950">
              Default Shipping Address
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('addresses')}
              className="text-xs font-bold text-[#054A50] hover:underline cursor-pointer"
            >
              Manage Addresses
            </button>
          </div>
          {defaultAddress ? (
            <div className="text-xs text-gray-700 space-y-1">
              <p className="font-bold text-gray-950">
                {defaultAddress.recipientName} · {defaultAddress.label}
              </p>
              <p>{defaultAddress.street}</p>
              {defaultAddress.apartment && <p>{defaultAddress.apartment}</p>}
              <p>
                {defaultAddress.city}, {defaultAddress.state} {defaultAddress.zipCode}
              </p>
              <p>{defaultAddress.country}</p>
            </div>
          ) : (
            <p className="text-xs text-gray-500">
              No saved address yet. Add an address for faster checkout.
            </p>
          )}
        </section>
      </div>

      {/* Recent Orders */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <h3 className="font-display font-extrabold text-base text-gray-950">
            Recent Orders
          </h3>
          {orders.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="text-xs font-bold text-[#054A50] hover:underline cursor-pointer"
            >
              View All Orders
            </button>
          )}
        </div>

        {recentOrders.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <ShoppingBag className="w-9 h-9 text-gray-300 mx-auto" />
            <div>
              <p className="text-sm font-bold text-gray-900">No orders placed yet</p>
              <p className="text-xs text-gray-500 mt-1">
                Orders completed through checkout will automatically appear here.
              </p>
            </div>
            <button
              type="button"
              onClick={onContinueShopping}
              className="px-5 py-2 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
            >
              Browse Eyewear
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {recentOrders.map((order) => {
              const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
              const firstItem = order.items[0];
              return (
                <div
                  key={order.orderNumber}
                  className="py-4 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {firstItem && (
                      <div className="w-16 h-12 rounded-lg bg-[#F5F9FA] border border-gray-200/70 p-1.5 flex items-center justify-center shrink-0">
                        <EyewearFrameSVG
                          shape={firstItem.product.shape}
                          swatch={firstItem.swatch}
                          lensType={getItemPreviewTint(firstItem)}
                          variant="front"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-gray-950">
                        Order #{order.orderNumber}
                      </p>
                      <p className="text-xs text-gray-600 truncate">
                        {order.placedAt} · {itemCount} {itemCount === 1 ? 'item' : 'items'} ·{' '}
                        {order.status || 'Confirmed (Demo)'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <span className="font-bold text-sm text-gray-950 tabular-nums">
                      ${order.pricing.total.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onViewOrderDetail(order.orderNumber)}
                      className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-900 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer"
                    >
                      View Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
