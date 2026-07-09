import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useLicense } from '../../contexts/LicenseContext';
import { isPlanAtLeast, LicensePlan } from '../../lib/permissions';

interface RequirePlanProps {
  plan: LicensePlan;
  children: React.ReactNode;
}

export const RequirePlan = ({ plan, children }: RequirePlanProps) => {
  const { details, loading } = useLicense();
  const location = useLocation();

  if (loading) {
    return (
      <div className="h-full min-h-[400px] w-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  const currentPlan = details?.plan || 'Free';

  if (!isPlanAtLeast(currentPlan, plan)) {
    // Redirect to upgrade page with state to show specific message
    return <Navigate to="/admin/upgrade-center" state={{ from: location.pathname, requiredPlan: plan }} replace />;
  }

  return <>{children}</>;
};
