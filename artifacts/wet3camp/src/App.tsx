import React, { lazy, Suspense } from 'react'
import { Switch, Route, Router as WouterRouter, Redirect, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/lib/sidebar-context";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { FollowProvider } from "@/lib/follow-context"
import { NotificationsProvider } from "@/lib/notifications-context";
import { BookingsProvider } from "@/lib/bookings-context"
import { FavoritesProvider } from "@/lib/favorites-context";
import { ProfileComparisonProvider } from "@/lib/profile-comparison-context";
import ComparisonTray from "@/components/ComparisonTray";
import BottomNav from "@/components/BottomNav";
import SupportChatWidget from "@/components/SupportChatWidget";
import { ImpersonationBanner } from "@/pages/view-as";
import ScrollRestoration from "@/components/ScrollRestoration";
import { Toaster } from "sonner";

// ── Lazy-load every page — each becomes its own JS chunk loaded on demand ─────
const NotFound        = lazy(() => import("@/pages/not-found"))
const Home            = lazy(() => import("@/pages/home"))
const Admin           = lazy(() => import("@/pages/admin"))
const Adverts         = lazy(() => import("@/pages/adverts"))
const Blacklist       = lazy(() => import("@/pages/blacklist"))
const Contact         = lazy(() => import("@/pages/contact"))
const ForEscorts      = lazy(() => import("@/pages/for-escorts"))
const Events          = lazy(() => import("@/pages/events"))
const Exclusive       = lazy(() => import("@/pages/exclusive"))
const Faqs            = lazy(() => import("@/pages/faqs"))
const Favorites       = lazy(() => import("@/pages/favorites"))
const Feeds           = lazy(() => import("@/pages/feeds"))
const FeaturedUpgrade = lazy(() => import("@/pages/featured-upgrade"))
const Install         = lazy(() => import("@/pages/install"))
const Live            = lazy(() => import("@/pages/live"))
const Login           = lazy(() => import("@/pages/login"))
const ForgotPassword  = lazy(() => import("@/pages/forgot-password"))
const ResetPassword   = lazy(() => import("@/pages/reset-password"))
const Messages        = lazy(() => import("@/pages/messages"))
const Lounge          = lazy(() => import("@/pages/lounge"))
const Profile         = lazy(() => import("@/pages/profile"))
const MyProfile       = lazy(() => import("@/pages/my-profile"))
const Register        = lazy(() => import("@/pages/register"))
const Reviews         = lazy(() => import("@/pages/reviews"))
const Rooms           = lazy(() => import("@/pages/rooms"))
const Shop            = lazy(() => import("@/pages/shop"))
const Testimonials    = lazy(() => import("@/pages/testimonials"))
const Tours           = lazy(() => import("@/pages/tours"))
const Videos          = lazy(() => import("@/pages/videos"))
const Blog            = lazy(() => import("@/pages/blog"))
const BlogPost        = lazy(() => import("@/pages/blog-post"))
const AreaEscorts     = lazy(() => import("@/pages/AreaEscorts"))
const PendingApproval = lazy(() => import("@/pages/pending-approval"))
const AuthCallback    = lazy(() => import("@/pages/auth-callback"))
const TelegramContinue = lazy(() => import("@/pages/telegram-continue"))
const Account         = lazy(() => import("@/pages/account"))
const ChooseRole      = lazy(() => import("@/pages/choose-role"))
const SearchPage      = lazy(() => import("@/pages/search"))
const SavedSearches   = lazy(() => import("@/pages/saved-searches"))
const CompareProfiles = lazy(() => import("@/pages/compare"))
const TierBenefits    = lazy(() => import("@/pages/tier-benefits"))
const TierUpgrade     = lazy(() => import("@/pages/tier-upgrade"))
const ClaimProfile    = lazy(() => import("@/pages/claim-profile"))
const LiveStream      = lazy(() => import("@/pages/live-stream"))
const PaymentHistory  = lazy(() => import("@/pages/payment-history"))
const Referral        = lazy(() => import("@/pages/referral"))
const ViewAs          = lazy(() => import("@/pages/view-as"))
const CityEscorts     = lazy(() => import("@/pages/CityEscorts"))

// ── Global QueryClient — aggressive caching + no pointless refetches ─────────
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime:          5 * 60 * 1000,   // data stays fresh 5 min
      gcTime:            15 * 60 * 1000,   // keep in cache 15 min
      retry:              1,
      refetchOnWindowFocus:    false,       // don't re-fetch when tab regains focus
      refetchOnReconnect:      true,
      refetchOnMount:          false,       // use cached data on re-mount
    },
  },
})

// ── Lightweight page spinner shown while a lazy chunk downloads ───────────────
function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-[#8B0000]/30 border-t-[#8B0000] rounded-full animate-spin" />
    </div>
  )
}

function ProtectedRoute({ component: Component, adminOnly = false, escortOnly = false, clientOnly = false }: { component: React.ComponentType; adminOnly?: boolean; escortOnly?: boolean; clientOnly?: boolean }) {
  const [location] = useLocation()
  const { isLoggedIn, isAdmin, isEscort, isClient, isPendingEscort, isAuthReady } = useAuth();
  if (!isAuthReady) return <PageLoader />;
  if (!isLoggedIn) {
    const loginPath = clientOnly && location === '/lounge'
      ? `/login?redirect=${encodeURIComponent(location)}`
      : '/login'
    return <Redirect to={loginPath} />;
  }
  if (adminOnly && !isAdmin) return <Redirect to="/" />;
  if (isPendingEscort) return <Redirect to="/pending-approval" />;
  if (escortOnly && !isEscort) return <Redirect to={isAdmin ? "/admin" : "/account"} />;
  if (clientOnly && !isClient) {
    if (isAdmin) return <Redirect to="/admin" />;
    if (isEscort) return <Redirect to="/my-profile" />;
    return <Redirect to="/" />;
  }
  return <Component />;
}

function AtProfileRoute() {
  const [location] = useLocation();
  if (location.startsWith('/@')) return <Profile />;
  return <NotFound />;
}

function Router() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/admin">{() => <ProtectedRoute component={Admin} adminOnly />}</Route>
        <Route path="/adverts" component={Adverts} />
        <Route path="/blacklist" component={Blacklist} />
        <Route path="/contact" component={Contact} />
        <Route path="/for-escorts" component={ForEscorts} />
        <Route path="/events" component={Events} />
        <Route path="/exclusive" component={Exclusive} />
        <Route path="/faqs" component={Faqs} />
        <Route path="/favorites">{() => <ProtectedRoute component={Favorites} />}</Route>
        <Route path="/featured-upgrade">{() => <ProtectedRoute component={FeaturedUpgrade} />}</Route>
        <Route path="/feeds" component={Feeds} />
        <Route path="/install" component={Install} />
        <Route path="/live" component={Live} />
        <Route path="/login" component={Login} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/messages">{() => <ProtectedRoute component={Messages} />}</Route>
        <Route path="/lounge" component={Lounge} />
        <Route path="/booking">{() => <Redirect to="/" />}</Route>
        <Route path="/bookings">{() => <Redirect to="/" />}</Route>
        <Route path="/my-profile">{() => <ProtectedRoute component={MyProfile} escortOnly />}</Route>
        <Route path="/profile" component={Profile} />
        <Route path="/profile/:slug" component={Profile} />
        <Route path="/register" component={Register} />
        <Route path="/reviews" component={Reviews} />
        <Route path="/rooms" component={Rooms} />
        <Route path="/shop" component={Shop} />
        <Route path="/testimonials" component={Testimonials} />
        <Route path="/tours" component={Tours} />
        <Route path="/videos" component={Videos} />
        <Route path="/blog" component={Blog} />
        <Route path="/blog/:slug" component={BlogPost} />
        <Route path="/pending-approval" component={PendingApproval} />
        <Route path="/account">{() => <ProtectedRoute component={Account} clientOnly />}</Route>
        <Route path="/auth/choose-role" component={ChooseRole} />
        <Route path="/auth/callback" component={AuthCallback} />
        <Route path="/auth/telegram/continue" component={TelegramContinue} />
        <Route path="/search" component={SearchPage} />
        <Route path="/saved-searches">{() => <ProtectedRoute component={SavedSearches} clientOnly />}</Route>
        <Route path="/compare" component={CompareProfiles} />
        <Route path="/tier-benefits" component={TierBenefits} />
        <Route path="/tier-upgrade">{() => <ProtectedRoute component={TierUpgrade} escortOnly />}</Route>
        <Route path="/claim/:id" component={ClaimProfile} />
        <Route path="/live/:escortId" component={LiveStream} />
        <Route path="/escorts/:city/:area" component={AreaEscorts} />
        <Route path="/escorts/:city" component={CityEscorts} />
        <Route path="/payment-history">{() => <ProtectedRoute component={PaymentHistory} />}</Route>
        <Route path="/referral">{() => <ProtectedRoute component={Referral} />}</Route>
        <Route path="/join" component={Register} />
        <Route path="/view-as" component={ViewAs} />
        <Route component={AtProfileRoute} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <AuthProvider>
          <NotificationsProvider>
            <BookingsProvider>
            <FavoritesProvider>
            <FollowProvider>
            <ProfileComparisonProvider>
              <SidebarProvider>
                <ImpersonationBanner />
                <ScrollRestoration />
                <Router />
                <SupportChatWidget />
                <Toaster theme="dark" richColors position="top-center" />
                <BottomNav />
                <ComparisonTray />
              </SidebarProvider>
            </ProfileComparisonProvider>
            </FollowProvider>
            </FavoritesProvider>
          </BookingsProvider>
          </NotificationsProvider>
        </AuthProvider>
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
