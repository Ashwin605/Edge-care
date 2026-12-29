import Navigation from '@/components/navigation/Navigation';
import Footer from '@/components/footer/Footer';
import ReroutingComparison from '@/components/demo/ReroutingComparison';

export default function ReroutingDemoPage() {
  return <>
    <Navigation />
    <main><ReroutingComparison /></main>
    <Footer />
  </>;
}
