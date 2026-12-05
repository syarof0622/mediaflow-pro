import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { inviteService } from '../services/inviteService';
import { showToast } from '../lib/toast';
import { Loader2, AlertCircle, Sparkles, CheckCircle2 } from 'lucide-react';
import { InviteAcceptSkeleton } from '../components/layout/PageSkeletons';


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
    return <InviteAcceptSkeleton />;
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-[16px] border border-[#EAECEF] p-7 text-center">
          <div className="w-12 h-12 bg-[#FEE2E2] text-[#DC2626] rounded-[12px] flex items-center justify-center mx-auto mb-4">
            <AlertCircle size={24} />
          </div>
          <h2 className="text-[19px] font-bold text-[#14151A] mb-2">Invalid Invite</h2>
          <p className="text-[13px] text-[#666D7C] mb-6">{error}</p>
          <button type="button" 
            onClick={() => navigate('/')}
            className="w-full h-[38px] bg-[#18181B] hover:bg-[#27272A] text-white text-[13px] font-semibold rounded-[9px] transition-colors cursor-pointer"
          >
            Go to Homepage
          </button>
        </div>
      </div>
    );
  }

  if (accepted) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-[16px] border border-[#EAECEF] p-7 text-center">
          <div className="w-12 h-12 bg-[#DCFCE7] text-[#15803D] rounded-[12px] flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={24} />
          </div>
          <h2 className="text-[19px] font-bold text-[#14151A] mb-2">Access Granted</h2>
          <p className="text-[13px] text-[#666D7C] mb-6">You have successfully joined. Redirecting...</p>
          <Loader2 className="w-5 h-5 animate-spin text-[#16A34A] mx-auto" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FB] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      
      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="bg-white py-7 px-6 rounded-[16px] sm:px-8 border border-[#EAECEF] text-center">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#7C6AF2] block mb-2">
            WORKSPACE INVITATION
          </span>
          
          <h2 className="text-[20px] font-bold tracking-[-0.02em] text-[#14151A] mb-1.5">
            Join {inviteDetails?.workspace_name || 'Workspace'}
          </h2>
          <p className="text-[12.5px] text-[#666D7C]">
            Accept this invitation to collaborate on active campaigns and deliverables.
          </p>
          
          <div className="bg-[#F8F9FB] rounded-xl p-4 my-6 text-left border border-[#EAECEF]">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-[#666D7C] font-medium">Workspace</span>
                <span className="font-semibold text-[#14151A]">{inviteDetails?.workspace_name || 'Unknown'}</span>
              </div>
              
              {inviteDetails?.team_name && (
                <div className="flex justify-between">
                  <span className="text-[#666D7C] font-medium">Team</span>
                  <span className="font-semibold text-[#14151A]">{inviteDetails.team_name}</span>
                </div>
              )}
              
              {inviteDetails?.campaign_name && (
                <div className="flex justify-between">
                  <span className="text-[#666D7C] font-medium">Campaign</span>
                  <span className="font-semibold text-[#14151A]">{inviteDetails.campaign_name}</span>
                </div>
              )}

              <div className="flex justify-between pt-3 border-t border-[#EAECEF]">
                <span className="text-[#666D7C] font-medium">Access Level</span>
                <span className="font-semibold text-[#7C6AF2] capitalize">{inviteDetails?.role || 'Member'}</span>
              </div>
            </div>
          </div>

          {!session ? (
            <div className="space-y-3">
              <p className="text-sm text-[#666D7C] mb-4">Sign in or create an account to accept this workspace invitation.</p>
              <button type="button" 
                onClick={handleLoginToAccept}
                className="w-full min-h-[44px] py-3 bg-[#18181B] hover:bg-[#27272A] text-white font-semibold rounded-[10px] transition-colors cursor-pointer"
              >
                Log In or Sign Up
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-sm text-[#666D7C] mb-4">Signed in as <b className="text-[#14151A]">{currentUser?.email}</b></p>
              <button type="button" 
                onClick={() => handleAccept()}
                className="w-full min-h-[44px] py-3 bg-[#18181B] hover:bg-[#27272A] text-white font-semibold rounded-[10px] transition-colors cursor-pointer"
              >
                Accept Invitation
              </button>
              <button type="button" 
                onClick={() => { localStorage.removeItem('pendingInviteToken'); navigate('/dashboard'); }}
                className="w-full min-h-[44px] py-3 bg-[#F4F5F7] hover:bg-[#ECEEF2] text-[#14151A] font-semibold rounded-[10px] transition-colors cursor-pointer"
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
