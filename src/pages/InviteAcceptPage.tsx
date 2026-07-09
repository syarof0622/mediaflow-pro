import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { inviteService } from '../services/inviteService';
import { showToast } from '../lib/toast';
import { Loader2, AlertCircle, Sparkles, CheckCircle2 } from 'lucide-react';


export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { session, profile: currentUser, initialized, refreshWorkspaces } = useAuthStore();

  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteDetails, setInviteDetails] = useState<any>(null);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (!initialized || !token) return;

    const checkInvite = async () => {
      try {
        const validation = await inviteService.validateInviteToken(token);
        if (!validation.valid) {
          setError(
            validation.reason === 'expired' ? 'This invite link has expired.' :
            validation.reason === 'disabled' ? 'This invite link has been disabled or revoked.' :
            validation.reason === 'max_uses_reached' ? 'This invite link has reached its maximum use limit.' :
            'This invite link is invalid or could not be found.'
          );
          setLoading(false);
          return;
        }
        
        setInviteDetails(validation);
        setLoading(false);
        
        // If user is already logged in, we check if they want to accept.
        // But if they came back from login with pendingToken, we can auto-accept.
        const pendingToken = localStorage.getItem('pendingInviteToken');
        if (pendingToken === token && session) {
          handleAccept(validation);
        }
      } catch (err: any) {
        console.error(err);
        setError('An error occurred while validating the invite link.');
        setLoading(false);
      }
    };

    checkInvite();
  }, [token, initialized, session]);

  const handleAccept = async (details = inviteDetails) => {
    if (!token || !session || !currentUser) return;
    setLoading(true);
    
    try {
      await inviteService.acceptInvite(token, currentUser.id);
      localStorage.removeItem('pendingInviteToken');
      // Refresh workspace list so new workspace appears in switcher
      await refreshWorkspaces();
      
      // Auto-switch to the new workspace
      const authStore = useAuthStore.getState();
      authStore.switchWorkspace({ id: details.workspace_id, name: details.workspace_name || 'Workspace' } as any);

      setAccepted(true);

      showToast.success('You have successfully joined!');
      
      // Navigate to destination
      setTimeout(() => {
        if (details.invite_type === 'campaign' || details.invite_type === 'campaign_team') {
          navigate(`/projects/${details.campaign_id}`);
        } else if (details.invite_type === 'team') {
          navigate('/workload');
        } else {
          navigate('/dashboard');
        }
      }, 1500);
      
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes('already accepted') || err.message?.includes('already have access')) {
         setAccepted(true);
         localStorage.removeItem('pendingInviteToken');
         setTimeout(() => {
           if (details.invite_type === 'campaign') navigate(`/projects/${details.campaign_id}`);
           else if (details.invite_type === 'team') navigate('/workload');
           else navigate('/dashboard');
         }, 1500);
      } else {
         setError(err.message || 'Failed to accept invite.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoginToAccept = () => {
    if (token) {
      localStorage.setItem('pendingInviteToken', token);
      navigate('/login');
    }
  };

  if (!initialized || loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          <p className="font-medium">Checking invite link...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-3xl shadow-xl border border-slate-100 p-8 text-center">
          <div className="w-16 h-16 bg-rose-100 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertCircle size={32} />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-3">Invalid Invite</h2>
          <p className="text-slate-500 mb-8">{error}</p>
          <button type="button" 
            onClick={() => navigate('/')}
            className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors"
          >
            Go to Homepage
          </button>
        </div>
      </div>
    );
  }

  if (accepted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-3xl shadow-xl border border-slate-100 p-8 text-center">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 size={32} />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-3">Access Granted</h2>
          <p className="text-slate-500 mb-8">You have successfully joined. Redirecting...</p>
          <Loader2 className="w-6 h-6 animate-spin text-emerald-500 mx-auto" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.1)_0%,transparent_50%)] pointer-events-none" />
      
      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="bg-white py-8 px-4 shadow-xl shadow-indigo-100/50 sm:rounded-2xl sm:px-10 border border-slate-100 text-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/20 mx-auto mb-6">
            <Sparkles size={32} strokeWidth={2.5} />
          </div>
          
          <h2 className="text-2xl font-extrabold text-slate-900 mb-2">You've been invited!</h2>
          
          <div className="bg-slate-50 rounded-xl p-4 my-6 text-left border border-slate-100">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Workspace</span>
                <span className="font-bold text-slate-900">{inviteDetails?.workspace_name || 'Unknown'}</span>
              </div>
              
              {inviteDetails?.team_name && (
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Team</span>
                  <span className="font-bold text-slate-900">{inviteDetails.team_name}</span>
                </div>
              )}
              
              {inviteDetails?.campaign_name && (
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Campaign</span>
                  <span className="font-bold text-slate-900">{inviteDetails.campaign_name}</span>
                </div>
              )}

              <div className="flex justify-between pt-3 border-t border-slate-200">
                <span className="text-slate-500 font-medium">Access Level</span>
                <span className="font-bold text-indigo-600 capitalize">{inviteDetails?.role || 'Member'}</span>
              </div>
            </div>
          </div>

          {!session ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-500 mb-4">You need to log in or create an account to accept this invitation.</p>
              <button type="button" 
                onClick={handleLoginToAccept}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md transition-all active:scale-[0.98]"
              >
                Log In or Sign Up
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-slate-500 mb-4">Logged in as <b>{currentUser?.email}</b></p>
              <button type="button" 
                onClick={() => handleAccept()}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md transition-all active:scale-[0.98]"
              >
                Accept Invitation
              </button>
              <button type="button" 
                onClick={() => { localStorage.removeItem('pendingInviteToken'); navigate('/dashboard'); }}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
