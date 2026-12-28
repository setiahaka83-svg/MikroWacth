import os
from cryptography.fernet import Fernet

def f():
 k=os.getenv('FERNET_KEY')
 return Fernet(k.encode()) if k else None
def enc(v):
 x=f(); return x.encrypt(v.encode()).decode() if x else v
def dec(v):
 if not v:return ''
 x=f()
 if not x:return v
 try:return x.decrypt(v.encode()).decode()
 except:return ''
