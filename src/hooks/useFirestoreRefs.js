import { useCallback } from 'react';
import { collection, doc } from 'firebase/firestore';
import { db, baseAppId } from '../services/firebase/config.js';

export default function useFirestoreRefs({ user }) {
  const userId = user.uid;

  const getCollectionRef = useCallback((colName) => {
    return collection(db, 'artifacts', baseAppId, 'users', userId, colName);
  }, [userId]);

  const getDocRef = useCallback((colName, id) => {
    return doc(db, 'artifacts', baseAppId, 'users', userId, colName, id);
  }, [userId]);

  return { getCollectionRef, getDocRef };
}
