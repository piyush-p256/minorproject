import { useRef, useEffect, useState } from 'react';
import Webcam from 'react-webcam';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Camera, CameraOff, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import axios from 'axios';

const CameraFeed = ({ rooms, onOccupancyDetected }) => {
  const api = process.env.REACT_APP_BACKEND_URL;
  const webcamRef = useRef(null);
  const canvasRef = useRef(null);
  const [isActive, setIsActive] = useState(false);
  const [selectedRooms, setSelectedRooms] = useState([]);
  const [poseLandmarker, setPoseLandmarker] = useState(null);
  const [humanDetected, setHumanDetected] = useState(false);
  const [lastDetectionTime, setLastDetectionTime] = useState(null);
  const [inactivityTimeout, setInactivityTimeout] = useState(5); // Default 5 minutes
  const detectionIntervalRef = useRef(null);
  const noDetectionTimeoutRef = useRef(null);
  const initialCheckDoneRef = useRef(false);

  useEffect(() => {
    // Fetch inactivity timeout setting
    const fetchSettings = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await axios.get(`${api}/settings/inactivity-timeout`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setInactivityTimeout(response.data.inactivity_timeout_minutes);
      } catch (error) {
        console.error('Failed to fetch settings:', error);
      }
    };
    
    fetchSettings();
    
    // Also refetch settings every 10 seconds to stay updated
    const settingsInterval = setInterval(fetchSettings, 10000);
    
    return () => {
      clearInterval(settingsInterval);
    };
  }, [api]);

  useEffect(() => {
    const loadModel = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm'
        );
        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numPoses: 5
        });
        setPoseLandmarker(landmarker);
      } catch (error) {
        console.error('Failed to load MediaPipe model:', error);
        toast.error('Failed to initialize human detection');
      }
    };

    loadModel();

    return () => {
      if (detectionIntervalRef.current) {
        clearInterval(detectionIntervalRef.current);
      }
      if (noDetectionTimeoutRef.current) {
        clearTimeout(noDetectionTimeoutRef.current);
      }
    };
  }, []);

  const detectPose = async () => {
    if (!webcamRef.current?.video || !poseLandmarker || !canvasRef.current) {
      return;
    }

    const video = webcamRef.current.video;
    const canvas = canvasRef.current;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');

      try {
        const results = await poseLandmarker.detectForVideo(video, performance.now());
        
        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const humanCurrentlyDetected = results.landmarks && results.landmarks.length > 0;

        if (humanCurrentlyDetected) {
          // Draw landmarks
          results.landmarks.forEach((landmarks) => {
            landmarks.forEach((landmark) => {
              ctx.beginPath();
              ctx.arc(
                landmark.x * canvas.width,
                landmark.y * canvas.height,
                5,
                0,
                2 * Math.PI
              );
              ctx.fillStyle = '#10b981';
              ctx.fill();
            });
          });

          // Human detected - update ALL selected rooms to OCCUPIED
          if (!humanDetected) {
            setHumanDetected(true);
            setLastDetectionTime(Date.now());
            // Update all selected rooms to occupied
            selectedRooms.forEach(roomId => {
              console.log(`Setting room ${roomId} to OCCUPIED`);
              onOccupancyDetected(roomId, true);
            });
            // toast.success('Human detected!', {
              //description: 'Rooms marked as occupied'
            //});
          }
          setLastDetectionTime(Date.now());
          initialCheckDoneRef.current = true;

          // Clear any existing no-detection timeout
          if (noDetectionTimeoutRef.current) {
            clearTimeout(noDetectionTimeoutRef.current);
            noDetectionTimeoutRef.current = null;
          }

          // Set timeout for no detection based on setting
          const timeoutMs = inactivityTimeout * 60 * 1000;
          noDetectionTimeoutRef.current = setTimeout(() => {
            console.log(`No human detected for ${inactivityTimeout} minutes, marking rooms as UNOCCUPIED`);
            setHumanDetected(false);
            // Update all selected rooms to unoccupied
            selectedRooms.forEach(roomId => {
              console.log(`Setting room ${roomId} to UNOCCUPIED after timeout`);
              onOccupancyDetected(roomId, false);
            });
            toast.info(`No human detected for ${inactivityTimeout} minutes`, {
              description: 'Rooms marked as unoccupied, devices turned OFF'
            });
            noDetectionTimeoutRef.current = null;
          }, timeoutMs);
        } else {
          // No human detected in current frame
          // On initial check after starting, mark rooms as unoccupied
          if (!initialCheckDoneRef.current) {
            console.log('Initial check: No human detected, marking rooms as UNOCCUPIED');
            selectedRooms.forEach(roomId => {
              console.log(`Setting room ${roomId} to UNOCCUPIED (initial)`);
              onOccupancyDetected(roomId, false);
            });
            initialCheckDoneRef.current = true;
          }
        }
      } catch (error) {
        console.error('Detection error:', error);
      }
    }
  };

  const startDetection = async () => {
    if (selectedRooms.length === 0) {
      toast.error('Please select at least one room');
      return;
    }
    
    // Fetch latest timeout settings before starting
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${api}/settings/inactivity-timeout`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const latestTimeout = response.data.inactivity_timeout_minutes;
      setInactivityTimeout(latestTimeout);
      
      setIsActive(true);
      setHumanDetected(false);
      setLastDetectionTime(null);
      initialCheckDoneRef.current = false;
      
      // Start detection
      detectionIntervalRef.current = setInterval(detectPose, 100); // Check every 100ms
      
      toast.info('Camera detection started', {
        description: `Inactivity timeout: ${latestTimeout} minute(s)`
      });
    } catch (error) {
      console.error('Failed to fetch latest settings:', error);
      // Still start detection with current timeout
      setIsActive(true);
      setHumanDetected(false);
      setLastDetectionTime(null);
      initialCheckDoneRef.current = false;
      detectionIntervalRef.current = setInterval(detectPose, 100);
      
      toast.info('Camera detection started');
    }
  };

  const stopDetection = () => {
    setIsActive(false);
    setHumanDetected(false);
    setLastDetectionTime(null);
    initialCheckDoneRef.current = false;
    
    if (detectionIntervalRef.current) {
      clearInterval(detectionIntervalRef.current);
      detectionIntervalRef.current = null;
    }
    if (noDetectionTimeoutRef.current) {
      clearTimeout(noDetectionTimeoutRef.current);
      noDetectionTimeoutRef.current = null;
    }
    
    toast.info('Camera detection stopped');
  };

  const handleRoomSelection = (roomId) => {
    setSelectedRooms(prev => {
      if (prev.includes(roomId)) {
        return prev.filter(id => id !== roomId);
      } else {
        return [...prev, roomId];
      }
    });
  };

  return (
    <div className="space-y-6">
      {rooms.length === 0 ? (
        <Card className="p-8 text-center">
          <AlertCircle className="w-12 h-12 text-slate-300 mx-auto mb-4" />
          <p className="text-slate-600">No rooms available</p>
          <p className="text-sm text-slate-500 mt-2">Add rooms to start camera-based detection</p>
        </Card>
      ) : (
        <>
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <h3 className="text-sm font-semibold text-slate-700 mb-3">
                Select Rooms for Camera Detection
              </h3>
              <p className="text-xs text-slate-500 mb-3">
                All selected rooms will use the same camera feed for occupancy detection
              </p>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                {rooms.map((room) => (
                  <button
                    key={room.id}
                    onClick={() => handleRoomSelection(room.id)}
                    disabled={isActive}
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                      selectedRooms.includes(room.id)
                        ? 'bg-cyan-500 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    } ${isActive ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    {room.name}
                  </button>
                ))}
              </div>
            </div>
            
            <div className="flex items-center justify-between">
              <div className="text-sm text-slate-600">
                <span className="font-semibold">{selectedRooms.length}</span> room(s) selected
                {inactivityTimeout && (
                  <span className="ml-4 text-slate-500">
                    • Inactivity timeout: {inactivityTimeout} min
                  </span>
                )}
              </div>
              <Button
                onClick={isActive ? stopDetection : startDetection}
                className={`flex items-center gap-2 ${
                  isActive
                    ? 'bg-red-500 hover:bg-red-600'
                    : 'bg-gradient-to-r from-cyan-500 to-blue-500'
                }`}
                data-testid="toggle-camera-btn"
              >
                {isActive ? (
                  <>
                    <CameraOff className="w-4 h-4" />
                    Stop Detection
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    Start Detection
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="relative">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="relative rounded-lg overflow-hidden bg-slate-900">
                <Webcam
                  ref={webcamRef}
                  audio={false}
                  screenshotFormat="image/jpeg"
                  videoConstraints={{
                    width: 640,
                    height: 480,
                    facingMode: 'user'
                  }}
                  className="w-full h-auto"
                />
                {!isActive && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <p className="text-white text-lg">Camera Inactive</p>
                  </div>
                )}
              </div>

              <div className="relative rounded-lg overflow-hidden bg-slate-900">
                <canvas
                  ref={canvasRef}
                  className="w-full h-auto"
                />
                {!isActive && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <p className="text-white text-lg">Detection Preview</p>
                  </div>
                )}
              </div>
            </div>

            {isActive && (
              <div className="mt-4 p-4 rounded-lg bg-white border border-slate-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-3 h-3 rounded-full ${
                      humanDetected ? 'bg-green-500 animate-pulse-slow' : 'bg-red-500'
                    }`}></div>
                    <span className="font-semibold text-slate-800">
                      {humanDetected ? 'Human Detected' : 'No Human Detected'}
                    </span>
                  </div>
                  {lastDetectionTime && (
                    <span className="text-sm text-slate-600">
                      Last seen: {new Date(lastDetectionTime).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-500 mt-2">
                  Selected rooms will be marked as unoccupied after {inactivityTimeout} minutes of no detection
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default CameraFeed;
