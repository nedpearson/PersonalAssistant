// LifeFlowBridge.m
// Objective-C bridge macro that registers the Swift native module with React Native.

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(LifeFlowBridge, NSObject)

// Auth token sharing
RCT_EXTERN_METHOD(setAuthToken:(NSString *)token)
RCT_EXTERN_METHOD(clearAuthToken)
RCT_EXTERN_METHOD(setApiBaseURL:(NSString *)url)
RCT_EXTERN_METHOD(setUserId:(NSString *)userId)
RCT_EXTERN_METHOD(setDeviceId:(NSString *)deviceId)

// Auth state check
RCT_EXTERN_METHOD(isAuthenticated:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

// Siri intent donation
RCT_EXTERN_METHOD(donateActivity:(NSString *)activityType
                  title:(NSString *)title
                  userInfo:(NSDictionary *)userInfo)

// Deep link handling
RCT_EXTERN_METHOD(getPendingDeepLink:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

// Notification permissions
RCT_EXTERN_METHOD(requestNotificationPermission:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

// Calendar/Reminder permissions
RCT_EXTERN_METHOD(requestCalendarAccess:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(requestRemindersAccess:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

@end
