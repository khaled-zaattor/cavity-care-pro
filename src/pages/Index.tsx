import { Navigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { useUserRole } from "@/hooks/useUserRole";
import Dashboard from "./Dashboard";

/**
 * Home page. The appointments page opens by default for everyone who can see
 * it; the others (receptionist) keep the dashboard. لوحة التحكم lives at /dashboard.
 */
const Index = () => {
  const { userRole, isLoading } = useUserRole();
  if (isLoading) return null;
  if (userRole && userRole !== "receptionist") return <Navigate to="/appointments" replace />;
  return (
    <Layout>
      <Dashboard />
    </Layout>
  );
};

export default Index;
