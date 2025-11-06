import { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Clock, Save } from 'lucide-react';

const Settings = ({ api }) => {
  const [inactivityTimeout, setInactivityTimeout] = useState(5);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${api}/settings/inactivity-timeout`);
      setInactivityTimeout(response.data.inactivity_timeout_minutes);
    } catch (error) {
      console.error('Failed to fetch settings:', error);
      toast.error('Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (inactivityTimeout < 1 || inactivityTimeout > 60) {
      toast.error('Timeout must be between 1 and 60 minutes');
      return;
    }

    try {
      setSaving(true);
      await axios.put(`${api}/settings/inactivity-timeout?timeout_minutes=${inactivityTimeout}`);
      toast.success('Settings saved successfully!', {
        description: 'New timeout will apply to future camera detections'
      });
    } catch (error) {
      console.error('Failed to save settings:', error);
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="glass-card border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-slate-800">
            <Clock className="w-5 h-5 text-cyan-500" />
            Inactivity Timeout
          </CardTitle>
          <CardDescription>
            Configure how long the system waits before marking a room as unoccupied when no human is detected
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="timeout">Timeout Duration (minutes)</Label>
            <div className="flex gap-3">
              <Input
                id="timeout"
                type="number"
                min="1"
                max="60"
                value={inactivityTimeout}
                onChange={(e) => setInactivityTimeout(parseInt(e.target.value) || 1)}
                className="max-w-xs"
                disabled={loading}
              />
              <Button
                onClick={handleSave}
                disabled={saving || loading}
                className="bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600"
              >
                <Save className="w-4 h-4 mr-2" />
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
            <p className="text-sm text-slate-500">
              When no human is detected for {inactivityTimeout} minute(s), all devices in the room will automatically turn off
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-semibold text-blue-900 mb-2">How it works</h4>
            <ul className="text-sm text-blue-800 space-y-1">
              <li>• Camera continuously monitors for human presence</li>
              <li>• If no human detected for the set duration, room is marked unoccupied</li>
              <li>• All lights and devices in unoccupied rooms turn OFF automatically</li>
              <li>• This helps save energy and reduce electricity costs</li>
            </ul>
          </div>
        </CardContent>
      </Card>

      <Card className="glass-card border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="text-slate-800">Energy Cost Settings</CardTitle>
          <CardDescription>
            Default electricity rate: ₹8.0 per kWh (typical for India)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-slate-600">
            This rate is used for cost estimation in the AI analytics. The rate is configurable in the API cost estimation endpoint.
          </p>
        </CardContent>
      </Card>
    </div>
  );
};

export default Settings;
