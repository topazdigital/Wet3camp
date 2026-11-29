import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-dark-bg px-4">
      <Card className="w-full max-w-md border border-color bg-card-bg">
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center gap-3">
            <AlertCircle className="h-8 w-8 shrink-0 text-[#FFD700]" />
            <h1 className="text-2xl font-bold text-text-light">Page not found</h1>
          </div>
          <p className="mt-4 text-sm text-text-muted">That Wet3Camp page doesn’t exist or may have moved.</p>
          <Link href="/" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#8B0000] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#a00000]">
            <ArrowLeft size={15} /> Back to home
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
