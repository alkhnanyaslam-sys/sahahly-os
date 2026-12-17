import Navbar from "@/components/Navbar";
import HomeLanding from "@/components/HomeLanding";
import WhatsAppCta from "@/components/WhatsAppCta";

export default function HomePage() {
  return (
    <>
      <Navbar />
      <HomeLanding />
      <WhatsAppCta variant="teacher" />
    </>
  );
}
